import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { env } from "../env";
import type { Store } from "./store";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS search_cache (
  key TEXT PRIMARY KEY, payload TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS wayback_cache (
  url TEXT PRIMARY KEY, archived_url TEXT, dead INTEGER NOT NULL, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS query_log (
  query TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 1, last_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS quota_usage (
  connector TEXT NOT NULL, window TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (connector, window)
);
`;

const now = () => Math.floor(Date.now() / 1000);

export class SqliteStore implements Store {
  private db: Database.Database;

  constructor(file: string) {
    if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    this.db = new Database(file);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(SCHEMA);
  }

  getSearchCache(key: string, maxAgeSeconds: number) {
    const row = this.db
      .prepare("SELECT payload, created_at FROM search_cache WHERE key = ?")
      .get(key) as { payload: string; created_at: number } | undefined;
    if (!row || now() - row.created_at > maxAgeSeconds) return null;
    return row.payload;
  }

  setSearchCache(key: string, payload: string) {
    this.db
      .prepare("INSERT OR REPLACE INTO search_cache (key, payload, created_at) VALUES (?, ?, ?)")
      .run(key, payload, now());
  }

  getWayback(url: string, maxAgeSeconds: number) {
    const row = this.db
      .prepare("SELECT archived_url, dead, created_at FROM wayback_cache WHERE url = ?")
      .get(url) as { archived_url: string | null; dead: number; created_at: number } | undefined;
    if (!row || now() - row.created_at > maxAgeSeconds) return null;
    return { archivedUrl: row.archived_url, dead: row.dead === 1 };
  }

  setWayback(url: string, archivedUrl: string | null, dead: boolean) {
    this.db
      .prepare("INSERT OR REPLACE INTO wayback_cache (url, archived_url, dead, created_at) VALUES (?, ?, ?, ?)")
      .run(url, archivedUrl, dead ? 1 : 0, now());
  }

  // Only the normalized query text and an aggregate count are stored. Never IPs.
  logQuery(q: string) {
    this.db
      .prepare(
        `INSERT INTO query_log (query, count, last_at) VALUES (?, 1, ?)
         ON CONFLICT(query) DO UPDATE SET count = count + 1, last_at = excluded.last_at`,
      )
      .run(q, now());
  }

  topQueries(limit: number) {
    return this.db
      .prepare("SELECT query, count FROM query_log ORDER BY count DESC, last_at DESC LIMIT ?")
      .all(limit) as { query: string; count: number }[];
  }

  popularQueriesLike(prefix: string, limit: number) {
    const escaped = prefix.replace(/[\\%_]/g, "\\$&");
    const rows = this.db
      .prepare("SELECT query FROM query_log WHERE query LIKE ? ESCAPE '\\' ORDER BY count DESC LIMIT ?")
      .all(`${escaped}%`, limit) as { query: string }[];
    return rows.map((r) => r.query);
  }

  getQuota(connector: string, window: string) {
    const row = this.db
      .prepare("SELECT used FROM quota_usage WHERE connector = ? AND window = ?")
      .get(connector, window) as { used: number } | undefined;
    return row?.used ?? 0;
  }

  addQuota(connector: string, window: string, amount: number) {
    this.db
      .prepare(
        `INSERT INTO quota_usage (connector, window, used) VALUES (?, ?, ?)
         ON CONFLICT(connector, window) DO UPDATE SET used = used + excluded.used`,
      )
      .run(connector, window, amount);
    return this.getQuota(connector, window);
  }
}

let instance: Store | undefined;

export function getStore(): Store {
  instance ??= new SqliteStore(env.databasePath);
  return instance;
}

/** Test hook. */
export function setStore(s: Store | undefined) {
  instance = s;
}
