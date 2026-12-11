import { z } from "zod";
import { getJson, stripHtml } from "../services/http";
import type { Connector } from "./types";

/**
 * WordPress.com Reader search: posts from personal WordPress blogs, including
 * ones on their own domains. Keyless public REST endpoint (v1.1); relevance is
 * loose, so it is one source among several.
 */
const schema = z.object({
  posts: z.array(
    z.object({
      URL: z.string(),
      title: z.string().nullish(),
      excerpt: z.string().nullish(),
      date: z.string().nullish(),
      featured_image: z.string().nullish(),
      site_name: z.string().nullish(),
      like_count: z.number().nullish(),
      discussion: z.object({ comment_count: z.number().nullish() }).nullish(),
    }),
  ),
});

export const wordpress: Connector = {
  id: "wordpress",
  types: ["blog"],
  // Measured at 3.8-5.8s per request (Dec 2026), above the 3.5s default.
  minTimeoutMs: 7000,
  enabled: () => true,
  async search(q, opts, signal) {
    const url = new URL("https://public-api.wordpress.com/rest/v1.1/read/search");
    url.searchParams.set("q", q);
    url.searchParams.set("number", String(Math.min(Math.max(opts.limit, 20), 30)));
    const data = await getJson(url.toString(), schema, signal);
    return data.posts
      .filter((p) => p.title)
      .map((p) => ({
        url: p.URL,
        title: stripHtml(p.title as string),
        snippet: stripHtml(p.excerpt ?? ""),
        type: "blog" as const,
        publishedAt: p.date ?? undefined,
        thumbnail: p.featured_image || undefined,
        author: p.site_name ? stripHtml(p.site_name) : undefined,
        engagement: { score: p.like_count ?? undefined, comments: p.discussion?.comment_count ?? undefined },
      }));
  },
};
