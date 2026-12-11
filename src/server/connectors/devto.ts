import { z } from "zod";
import { getJson } from "../services/http";
import type { Connector } from "./types";

/** DEV Community (dev.to) article search: personal posts by individual developers. */
const schema = z.array(
  z.object({
    title: z.string(),
    url: z.string(),
    description: z.string().nullish(),
    published_timestamp: z.string().nullish(),
    cover_image: z.string().nullish(),
    social_image: z.string().nullish(),
    public_reactions_count: z.number().nullish(),
    comments_count: z.number().nullish(),
  }),
);

export const devto: Connector = {
  id: "devto",
  types: ["blog"],
  enabled: () => true,
  async search(q, opts, signal) {
    const url = new URL("https://dev.to/api/articles/search");
    url.searchParams.set("q", q);
    url.searchParams.set("per_page", String(Math.min(Math.max(opts.limit, 20), 30)));
    const data = await getJson(url.toString(), schema, signal);
    return data.map((r) => ({
      url: r.url,
      title: r.title,
      snippet: r.description ?? "",
      type: "blog" as const,
      publishedAt: r.published_timestamp ?? undefined,
      thumbnail: r.cover_image ?? r.social_image ?? undefined,
      engagement: { score: r.public_reactions_count ?? undefined, comments: r.comments_count ?? undefined },
    }));
  },
};
