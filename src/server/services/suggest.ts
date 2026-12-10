import { z } from "zod";
import { getStore } from "../db/sqlite";
import { getJson } from "./http";

const opensearch = z.tuple([z.string(), z.array(z.string())]).rest(z.unknown());

/** Related/typeahead suggestions: popular logged queries first, then Wikipedia article titles. */
export async function suggest(q: string, signal: AbortSignal): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (s: string) => {
    const k = s.trim().toLowerCase();
    if (k && k !== q.toLowerCase() && !seen.has(k)) {
      seen.add(k);
      out.push(s.trim());
    }
  };
  try {
    for (const s of getStore().popularQueriesLike(q.toLowerCase(), 4)) add(s);
  } catch {
    /* log is optional */
  }
  try {
    const url = new URL("https://en.wikipedia.org/w/api.php");
    url.searchParams.set("action", "opensearch");
    url.searchParams.set("search", q);
    url.searchParams.set("limit", "6");
    url.searchParams.set("namespace", "0");
    url.searchParams.set("format", "json");
    const [, titles] = await getJson(url.toString(), opensearch, signal);
    for (const t of titles) add(t);
  } catch {
    /* Wikipedia unavailable: popular queries alone are fine */
  }
  return out.slice(0, 8);
}
