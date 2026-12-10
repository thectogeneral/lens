import { RESULT_TYPES, type ResultType } from "./types";

export const MAX_QUERY_LENGTH = 200;

export function normalizeQuery(q: string | null | undefined): string {
  return (q ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_LENGTH).trim();
}

export function parseTypes(raw: string | null | undefined): ResultType[] {
  if (!raw) return [];
  const wanted = new Set(raw.split(",").map((s) => s.trim()));
  return RESULT_TYPES.filter((t) => wanted.has(t));
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
