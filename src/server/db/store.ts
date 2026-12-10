/**
 * Storage interface. SQLite implements it now; a Postgres implementation can
 * replace it later without touching callers.
 */
export interface Store {
  getSearchCache(key: string, maxAgeSeconds: number): string | null;
  setSearchCache(key: string, payload: string): void;
  getWayback(url: string, maxAgeSeconds: number): { archivedUrl: string | null; dead: boolean } | null;
  setWayback(url: string, archivedUrl: string | null, dead: boolean): void;
  logQuery(normalizedQuery: string): void;
  topQueries(limit: number): { query: string; count: number }[];
  popularQueriesLike(prefix: string, limit: number): string[];
  getQuota(connector: string, window: string): number;
  addQuota(connector: string, window: string, amount: number): number;
}
