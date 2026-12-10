import { z } from "zod";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const schema = z.object({
  query: z
    .object({
      pages: z.record(
        z.string(),
        z.object({
          title: z.string(),
          index: z.number().optional(),
          extract: z.string().optional(),
          thumbnail: z.object({ source: z.string() }).optional(),
        }),
      ),
    })
    .optional(), // absent when there are no hits
});

export const wikipedia: Connector = {
  id: "wikipedia",
  types: ["reference"],
  enabled: () => true,
  async search(q, opts, signal) {
    const url = new URL("https://en.wikipedia.org/w/api.php");
    const p = url.searchParams;
    p.set("action", "query");
    p.set("generator", "search");
    p.set("gsrsearch", q);
    p.set("gsrlimit", String(Math.min(opts.limit, 15)));
    p.set("prop", "pageimages|extracts");
    p.set("exintro", "1");
    p.set("explaintext", "1");
    p.set("exlimit", "max");
    p.set("piprop", "thumbnail");
    p.set("pithumbsize", "300");
    p.set("format", "json");
    const data = await getJson(url.toString(), schema, signal);
    const pages = Object.values(data.query?.pages ?? {}).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
    return pages.map((pg) => ({
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(pg.title.replace(/ /g, "_"))}`,
      title: pg.title,
      snippet: pg.extract ?? "",
      type: "reference" as const,
      thumbnail: pg.thumbnail?.source,
    }));
  },
};
