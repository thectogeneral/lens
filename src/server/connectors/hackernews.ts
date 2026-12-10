import { z } from "zod";
import { domainOf } from "@/lib/query";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const schema = z.object({
  hits: z.array(
    z.object({
      objectID: z.string(),
      title: z.string().nullish(),
      url: z.string().nullish(),
      story_text: z.string().nullish(),
      points: z.number().nullish(),
      num_comments: z.number().nullish(),
      created_at: z.string().nullish(),
      author: z.string().nullish(),
    }),
  ),
});

export const hackernews: Connector = {
  id: "hackernews",
  types: ["discussion"],
  enabled: () => true,
  async search(q, opts, signal) {
    const url = new URL("https://hn.algolia.com/api/v1/search");
    url.searchParams.set("query", q);
    url.searchParams.set("tags", "story");
    url.searchParams.set("hitsPerPage", String(Math.min(opts.limit, 30)));
    const data = await getJson(url.toString(), schema, signal);
    return data.hits
      .filter((h) => h.title)
      .map((h) => {
        const linked = h.url ? domainOf(h.url) : "";
        return {
          // Link to the discussion thread itself; the submitted article is already covered by web sources.
          url: `https://news.ycombinator.com/item?id=${h.objectID}`,
          title: h.title as string,
          snippet: h.story_text ?? (linked ? `Discussion of an article on ${linked}` : "Hacker News discussion"),
          type: "discussion" as const,
          publishedAt: h.created_at ?? undefined,
          author: h.author ?? undefined,
          engagement: { score: h.points ?? undefined, comments: h.num_comments ?? undefined },
        };
      });
  },
};
