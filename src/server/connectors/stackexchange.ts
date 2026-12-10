import { z } from "zod";
import { env } from "../env";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const schema = z.object({
  items: z.array(
    z.object({
      title: z.string(),
      link: z.string(),
      score: z.number().optional(),
      answer_count: z.number().optional(),
      view_count: z.number().optional(),
      creation_date: z.number().optional(),
      tags: z.array(z.string()).optional(),
      owner: z.object({ display_name: z.string().optional() }).optional(),
    }),
  ),
});

/** Site is configurable; Stack Overflow is the default. */
const site = () => process.env.STACKEXCHANGE_SITE || "stackoverflow";

export const stackexchange: Connector = {
  id: "stackexchange",
  types: ["discussion"],
  enabled: () => true, // works keyless (300 req/day/IP); a key only raises the quota
  async search(q, opts, signal) {
    const url = new URL("https://api.stackexchange.com/2.3/search/advanced");
    const p = url.searchParams;
    p.set("q", q);
    p.set("site", site());
    p.set("order", "desc");
    p.set("sort", "relevance");
    p.set("pagesize", String(Math.min(opts.limit, 15)));
    if (env.stackKey) p.set("key", env.stackKey);
    const data = await getJson(url.toString(), schema, signal);
    return data.items.map((i) => ({
      url: i.link,
      title: i.title,
      snippet: [i.tags?.length ? `Tags: ${i.tags.join(", ")}` : "", `${i.answer_count ?? 0} answers`]
        .filter(Boolean)
        .join(" · "),
      type: "discussion" as const,
      publishedAt: i.creation_date ? new Date(i.creation_date * 1000).toISOString() : undefined,
      author: i.owner?.display_name,
      engagement: { score: i.score, comments: i.answer_count, views: i.view_count },
    }));
  },
};
