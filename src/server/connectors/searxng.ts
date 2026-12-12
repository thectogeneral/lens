import { z } from "zod";
import { env } from "../env";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const schema = z.object({
  unresponsive_engines: z.array(z.array(z.string())).nullish(),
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

/**
 * `pages` result pages are fetched per query. Keep it small: every page is an
 * upstream engine request, and bursts get the engines rate-limited/CAPTCHA'd.
 */
function makeSearxng(id: string, buildQuery: (q: string) => string, PAGES: number): Connector {
  return {
  id,
  types: ["article", "blog"],
  // SearXNG waits for its slowest engine (outgoing.request_timeout = 4s).
  minTimeoutMs: 5500,
  enabled: () => Boolean(env.searxngUrl),
  async search(q, opts, signal) {
    // One page is ~20-35 results; fetch several in parallel so long-tail pages
    // that sit below the first page can surface. Page 1 failing fails the
    // connector; later pages are best-effort.
    const fetchPage = (pageno: number) => {
      const url = new URL("/search", env.searxngUrl);
      url.searchParams.set("q", buildQuery(q));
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
    // SearXNG answers 200 with no results when its upstream engines time out or
    // are CAPTCHA'd. Report that as an error (not cached, visible in the UI)
    // rather than a genuine "nothing found".
    const down = first.value.unresponsive_engines ?? [];
    if (first.value.results.length === 0 && down.length > 0) {
      throw new Error(`searxng engines unavailable: ${down.map((e) => e.join(" ")).join(", ")}`);
    }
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
}

export const searxng = makeSearxng("searxng", (q) => q, 2);

/**
 * Same SearXNG instance, but the query is nudged toward the personal web
 * (newsletters, "my thoughts" posts, personal blogs). Results are retyped as
 * blogs only when the URL looks like one (see lib/blog.ts).
 */
export const searxngBlogs = makeSearxng(
  "searxng-blogs",
  (q) => `${q} ("my thoughts" OR newsletter OR "personal blog")`,
  1,
);

/** Newsletter and personal-blog platforms, queried by site. */
export const searxngNewsletters = makeSearxng(
  "searxng-newsletters",
  (q) =>
    `${q} (site:beehiiv.com OR site:buttondown.com OR site:ghost.io OR site:bearblog.dev OR site:mataroa.blog OR site:micro.blog OR site:substack.com OR site:wordpress.com)`,
  1,
);
