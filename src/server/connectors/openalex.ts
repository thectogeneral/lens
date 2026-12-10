import { z } from "zod";
import { env } from "../env";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const schema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      doi: z.string().nullish(),
      title: z.string().nullish(),
      publication_date: z.string().nullish(),
      cited_by_count: z.number().nullish(),
      primary_location: z.object({ landing_page_url: z.string().nullish() }).nullish(),
      authorships: z.array(z.object({ author: z.object({ display_name: z.string().nullish() }).nullish() })).nullish(),
      abstract_inverted_index: z.record(z.string(), z.array(z.number())).nullish(),
    }),
  ),
});

/** OpenAlex stores abstracts as word → positions. Rebuild the first part as plain text. */
export function abstractFromIndex(idx: Record<string, number[]> | null | undefined, maxWords = 60): string {
  if (!idx) return "";
  const words: string[] = [];
  for (const [w, positions] of Object.entries(idx)) for (const pos of positions) words[pos] = w;
  return words.filter(Boolean).slice(0, maxWords).join(" ");
}

export const openalex: Connector = {
  id: "openalex",
  types: ["paper"],
  enabled: () => true, // keyless; OPENALEX_API_KEY raises the free daily budget
  async search(q, opts, signal) {
    const url = new URL("https://api.openalex.org/works");
    const p = url.searchParams;
    p.set("search", q);
    p.set("per-page", String(Math.min(opts.limit, 25)));
    p.set(
      "select",
      "id,doi,title,publication_date,cited_by_count,primary_location,authorships,abstract_inverted_index",
    );
    if (env.contactEmail) p.set("mailto", env.contactEmail); // polite pool
    if (process.env.OPENALEX_API_KEY) p.set("api_key", process.env.OPENALEX_API_KEY);
    const data = await getJson(url.toString(), schema, signal);
    return data.results
      .filter((w) => w.title)
      .map((w) => {
        const authors = (w.authorships ?? []).map((a) => a.author?.display_name).filter(Boolean) as string[];
        return {
          url: w.primary_location?.landing_page_url || w.doi || w.id,
          title: w.title as string,
          snippet: abstractFromIndex(w.abstract_inverted_index),
          type: "paper" as const,
          publishedAt: w.publication_date ?? undefined,
          author: authors.length > 2 ? `${authors.slice(0, 2).join(", ")} et al.` : authors.join(", ") || undefined,
          engagement: { score: w.cited_by_count ?? undefined },
        };
      });
  },
};
