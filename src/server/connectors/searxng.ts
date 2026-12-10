import { z } from "zod";
import { env } from "../env";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const schema = z.object({
  results: z.array(
    z.object({
      url: z.string(),
      title: z.string(),
      content: z.string().nullish(),
      publishedDate: z.string().nullish(),
      thumbnail: z.string().nullish(),
      img_src: z.string().nullish(),
    }),
  ),
});

/** Result pages fetched per query. */
const PAGES = 3;

export const searxng: Connector = {
  id: "searxng",
  types: ["article", "blog"],
  enabled: () => Boolean(env.searxngUrl),
  async search(q, opts, signal) {
    // One page is ~20-35 results; fetch several in parallel so long-tail pages
    // that sit below the first page can surface. Page 1 failing fails the
    // connector; later pages are best-effort.
    const fetchPage = (pageno: number) => {
      const url = new URL("/search", env.searxngUrl);
      url.searchParams.set("q", q);
      url.searchParams.set("format", "json");
      url.searchParams.set("safesearch", "1");
      url.searchParams.set("pageno", String(pageno));
      return getJson(url.toString(), schema, signal);
    };
    const pages = await Promise.allSettled(
      Array.from({ length: PAGES }, (_, i) => fetchPage(i + 1)),
    );
    const first = pages[0];
    if (!first || first.status === "rejected") throw first?.reason ?? new Error("searxng failed");
    const seen = new Set<string>();
    const rows = pages
      .flatMap((p) => (p.status === "fulfilled" ? p.value.results : []))
      .filter((r) => !seen.has(r.url) && seen.add(r.url));
    return rows.slice(0, Math.max(opts.limit, 40) * PAGES).map((r) => ({
      url: r.url,
      title: r.title,
      snippet: r.content ?? "",
      type: "article" as const,
      publishedAt: r.publishedDate ?? undefined,
      thumbnail: r.thumbnail ?? r.img_src ?? undefined,
    }));
  },
};
