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

export const searxng: Connector = {
  id: "searxng",
  types: ["article", "blog"],
  enabled: () => Boolean(env.searxngUrl),
  async search(q, opts, signal) {
    const url = new URL("/search", env.searxngUrl);
    url.searchParams.set("q", q);
    url.searchParams.set("format", "json");
    url.searchParams.set("safesearch", "1");
    const data = await getJson(url.toString(), schema, signal);
    return data.results.slice(0, opts.limit).map((r) => ({
      url: r.url,
      title: r.title,
      snippet: r.content ?? "",
      type: "article" as const,
      publishedAt: r.publishedDate ?? undefined,
      thumbnail: r.thumbnail ?? r.img_src ?? undefined,
    }));
  },
};
