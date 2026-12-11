import { z } from "zod";
import { getJson } from "../services/http";
import type { Connector } from "./types";

/**
 * Substack post search: independent newsletters. Uses Substack's public search
 * endpoint (keyless, undocumented; see DECISIONS.md), so the schema is lenient
 * and a failure only marks this source as errored.
 */
const schema = z.object({
  results: z.array(
    z.object({
      title: z.string().nullish(),
      canonical_url: z.string().nullish(),
      subtitle: z.string().nullish(),
      description: z.string().nullish(),
      truncated_body_text: z.string().nullish(),
      post_date: z.string().nullish(),
      cover_image: z.string().nullish(),
      reaction_count: z.number().nullish(),
      comment_count: z.number().nullish(),
    }),
  ),
});

export const substack: Connector = {
  id: "substack",
  types: ["blog"],
  enabled: () => true,
  async search(q, opts, signal) {
    // Two pages (~12 posts each); the second is best-effort.
    const page = (n: number) => {
      const url = new URL("https://substack.com/api/v1/post/search");
      url.searchParams.set("query", q);
      url.searchParams.set("page", String(n));
      url.searchParams.set("includePlatformResults", "true");
      return getJson(url.toString(), schema, signal);
    };
    const [first, second] = await Promise.allSettled([page(0), page(1)]);
    if (first.status === "rejected") throw first.reason;
    const results = [...first.value.results, ...(second.status === "fulfilled" ? second.value.results : [])];
    const seen = new Set<string>();
    return results
      .filter((r) => r.title && r.canonical_url && !seen.has(r.canonical_url) && seen.add(r.canonical_url))
      .slice(0, Math.max(opts.limit, 25))
      .map((r) => ({
        url: r.canonical_url as string,
        title: r.title as string,
        snippet: r.subtitle || r.description || r.truncated_body_text || "",
        type: "blog" as const,
        publishedAt: r.post_date ?? undefined,
        thumbnail: r.cover_image ?? undefined,
        engagement: { score: r.reaction_count ?? undefined, comments: r.comment_count ?? undefined },
      }));
  },
};
