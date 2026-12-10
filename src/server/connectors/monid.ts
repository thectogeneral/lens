import { z } from "zod";
import { env, userAgent } from "../env";
import { consumeQuota } from "../services/quota";
import type { RawResult, ResultType } from "@/lib/types";
import type { Connector } from "./types";

/**
 * Monid "Simple Free Tools" (provider `sft`). Calls go through the generic
 * `POST https://api.monid.ai/v1/run` with a Bearer key. The free tier is
 * 50 calls/hour and 200/day, shared across all social tools of the workspace,
 * so every Monid connector draws from the single "monid" quota pool.
 */
const RUN_URL = "https://api.monid.ai/v1/run";

const itemSchema = z
  .object({
    url: z.string().nullish(),
    title: z.string().nullish(),
    text: z.string().nullish(),
    author: z.string().nullish(),
    subreddit: z.string().nullish(),
    likes: z.number().nullish(),
    comments: z.number().nullish(),
    views: z.number().nullish(),
    postedAt: z.union([z.string(), z.number()]).nullish(),
    thumbnailUrl: z.string().nullish(),
  })
  .passthrough();
export type MonidItem = z.infer<typeof itemSchema>;

const runSchema = z
  .object({ status: z.string().optional(), output: z.unknown().optional(), providerResponse: z.unknown().optional() })
  .passthrough();

/** The output container shape is not published without a key, so accept an array or the first array-valued field. */
export function extractItems(output: unknown): MonidItem[] {
  let arr: unknown = output;
  if (!Array.isArray(arr) && arr && typeof arr === "object") {
    arr = Object.values(arr as Record<string, unknown>).find(Array.isArray);
  }
  if (!Array.isArray(arr)) return [];
  const items: MonidItem[] = [];
  for (const raw of arr) {
    const parsed = itemSchema.safeParse(raw);
    if (parsed.success) items.push(parsed.data);
  }
  return items;
}

function toIso(v: string | number | null | undefined): string | undefined {
  if (v === null || v === undefined) return undefined;
  const t = typeof v === "number" ? (v < 1e12 ? v * 1000 : v) : Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

async function run(endpoint: string, q: string, signal: AbortSignal): Promise<MonidItem[]> {
  consumeQuota("monid");
  const res = await fetch(RUN_URL, {
    method: "POST",
    signal,
    headers: {
      "User-Agent": userAgent(),
      Authorization: `Bearer ${env.monidKey}`,
      "Content-Type": "application/json",
    },
    // maxCost 0 guarantees this can never spend money: only free endpoints may run.
    body: JSON.stringify({ provider: "sft", endpoint, maxCost: 0, input: { body: { query: q } } }),
  });
  if (res.status === 404) return []; // documented: "no match answers 404"
  if (!res.ok) throw new Error(`HTTP ${res.status} from api.monid.ai`);
  const run = runSchema.parse(await res.json());
  if (run.status && run.status !== "COMPLETED") throw new Error(`Monid run ${run.status}`);
  return extractItems(run.output);
}

function make(
  id: string,
  endpoint: string,
  type: ResultType,
  map: (i: MonidItem) => RawResult | null,
): Connector {
  return {
    id,
    types: [type],
    enabled: () => Boolean(env.monidKey),
    async search(q, opts, signal) {
      const items = await run(endpoint, q, signal);
      return items.slice(0, opts.limit).flatMap((i) => map(i) ?? []);
    },
  };
}

export const monidReddit = make("monid-reddit", "/free/reddit/search", "discussion", (i) =>
  i.url && i.title
    ? {
        url: i.url,
        title: i.title,
        snippet: i.text ?? (i.subreddit ? `Posted in r/${i.subreddit}` : ""),
        type: "discussion",
        publishedAt: toIso(i.postedAt),
        thumbnail: i.thumbnailUrl ?? undefined,
        author: i.author ?? undefined,
        engagement: { score: i.likes ?? undefined, comments: i.comments ?? undefined },
      }
    : null,
);

export const monidTiktok = make("monid-tiktok", "/free/tiktok/search", "video", (i) =>
  i.url && (i.text || i.title)
    ? {
        url: i.url,
        title: (i.title ?? i.text) as string,
        snippet: i.title ? (i.text ?? "") : "",
        type: "video",
        publishedAt: toIso(i.postedAt),
        thumbnail: i.thumbnailUrl ?? undefined,
        author: i.author ?? undefined,
        engagement: { score: i.likes ?? undefined, comments: i.comments ?? undefined, views: i.views ?? undefined },
      }
    : null,
);
