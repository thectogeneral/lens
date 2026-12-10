import type { z } from "zod";
import { userAgent } from "../env";

/** GET JSON with our User-Agent, abort support, and Zod validation of the response. */
export async function getJson<S extends z.ZodType>(
  url: string,
  schema: S,
  signal: AbortSignal,
  headers: Record<string, string> = {},
): Promise<z.infer<S>> {
  const res = await fetch(url, {
    signal,
    headers: { "User-Agent": userAgent(), Accept: "application/json", ...headers },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  const json: unknown = await res.json();
  return schema.parse(json);
}

export function stripHtml(s: string | undefined | null): string {
  if (!s) return "";
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
