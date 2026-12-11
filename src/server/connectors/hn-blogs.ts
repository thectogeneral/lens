import { z } from "zod";
import { isIndependentSite } from "@/lib/blog";
import { getJson } from "../services/http";
import type { Connector } from "./types";

/**
 * Posts on people's own domains that were shared on Hacker News. Same Algolia
 * API as the `hackernews` connector, but this one links to the article itself
 * and keeps only links to sites that are not big platforms or publishers.
 */
const schema = z.object({
  hits: z.array(
    z.object({
      title: z.string().nullish(),
      url: z.string().nullish(),
      points: z.number().nullish(),
      num_comments: z.number().nullish(),
      created_at: z.string().nullish(),
      author: z.string().nullish(),
    }),
  ),
});

export const hnBlogs: Connector = {
  id: "hn-blogs",
  types: ["blog"],
  enabled: () => true,
  async search(q, opts, signal) {
    const url = new URL("https://hn.algolia.com/api/v1/search");
    url.searchParams.set("query", q);
    url.searchParams.set("tags", "story");
    url.searchParams.set("hitsPerPage", "60");
    const data = await getJson(url.toString(), schema, signal);
    return data.hits
      .filter((h) => h.title && h.url && isIndependentSite(h.url))
      .slice(0, Math.max(opts.limit, 30))
      .map((h) => ({
        url: h.url as string,
        title: h.title as string,
        snippet: `Shared on Hacker News${h.points ? ` (${h.points} points)` : ""}`,
        type: "blog" as const,
        publishedAt: h.created_at ?? undefined,
        engagement: { score: h.points ?? undefined, comments: h.num_comments ?? undefined },
      }));
  },
};
