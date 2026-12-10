import { z } from "zod";
import { getJson } from "../services/http";
import type { Connector } from "./types";

/**
 * Marginalia Search: a search engine for the small, independent web (personal
 * sites and blogs). Results are licensed CC-BY-NC-SA 4.0 (attribution in /about).
 * The shared key "public" is rate-limited (HTTP 429/503); a free personal key
 * from contact@marginalia-search.com goes in MARGINALIA_API_KEY.
 */
const schema = z.object({
  results: z.array(z.object({ url: z.string(), title: z.string(), description: z.string().nullish() })),
});

export const marginalia: Connector = {
  id: "marginalia",
  types: ["blog"],
  enabled: () => true,
  async search(q, opts, signal) {
    const url = new URL("https://api2.marginalia-search.com/search");
    url.searchParams.set("query", q);
    url.searchParams.set("count", String(Math.min(opts.limit, 15)));
    url.searchParams.set("dc", "2"); // at most 2 results per domain
    const key = process.env.MARGINALIA_API_KEY || "public";
    const data = await getJson(url.toString(), schema, signal, { "API-Key": key });
    return data.results.map((r) => ({
      url: r.url,
      title: r.title,
      snippet: r.description ?? "",
      type: "blog" as const,
    }));
  },
};
