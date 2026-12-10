import { z } from "zod";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const strOrList = z.union([z.string(), z.array(z.string())]).optional();
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const schema = z.object({
  response: z.object({
    docs: z.array(
      z.object({
        identifier: z.string(),
        title: strOrList,
        description: strOrList,
        creator: strOrList,
        date: z.string().optional(),
        downloads: z.number().optional(),
      }),
    ),
  }),
});

export const internetArchive: Connector = {
  id: "internet-archive",
  types: ["archived"],
  enabled: () => true,
  async search(q, opts, signal) {
    const url = new URL("https://archive.org/advancedsearch.php");
    const p = url.searchParams;
    // Quote-free query keeps relevance behaviour; restrict to readable/watchable media.
    p.set("q", `(${q}) AND mediatype:(texts OR movies OR audio OR web)`);
    for (const f of ["identifier", "title", "description", "creator", "date", "downloads"]) p.append("fl[]", f);
    p.set("rows", String(Math.min(opts.limit, 25)));
    p.set("page", "1");
    p.set("output", "json");
    const data = await getJson(url.toString(), schema, signal);
    return data.response.docs
      .filter((d) => first(d.title))
      .map((d) => ({
        url: `https://archive.org/details/${encodeURIComponent(d.identifier)}`,
        title: first(d.title) as string,
        snippet: Array.isArray(d.description) ? d.description.join(" ") : (d.description ?? ""),
        type: "archived" as const,
        publishedAt: d.date,
        thumbnail: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
        author: first(d.creator),
        engagement: { views: d.downloads },
      }));
  },
};
