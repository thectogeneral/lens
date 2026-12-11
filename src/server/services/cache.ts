import { createHash } from "node:crypto";
import type { ResultType, SearchResponse } from "@/lib/types";
import { getStore } from "../db/sqlite";
import { env } from "../env";

export function cacheKey(normalizedQuery: string, types: ResultType[]): string {
  return createHash("sha1")
    .update("v3|" + normalizedQuery.toLowerCase() + "|" + [...types].sort().join(","))
    .digest("hex");
}

export function getCachedSearch(key: string): SearchResponse | null {
  const raw = getStore().getSearchCache(key, env.cacheTtlSeconds);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SearchResponse;
  } catch {
    return null;
  }
}

export function setCachedSearch(key: string, response: SearchResponse): void {
  getStore().setSearchCache(key, JSON.stringify(response));
}
