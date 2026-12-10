import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { normalizeQuery, parseTypes } from "@/lib/query";
import { SqliteStore, getStore, setStore } from "@/server/db/sqlite";
import { checkRateLimit, resetRateLimit } from "@/server/services/ratelimit";
import { isBlockedQuery } from "@/server/services/safety";
import { isCacheable } from "@/server/pipeline/search";
import { cacheKey } from "@/server/services/cache";

beforeEach(() => {
  setStore(new SqliteStore(":memory:"));
  resetRateLimit();
});
afterEach(() => setStore(undefined));

describe("query handling", () => {
  it("trims, collapses whitespace and caps at 200 chars", () => {
    expect(normalizeQuery("  hello    world \n")).toBe("hello world");
    expect(normalizeQuery("a".repeat(500))).toHaveLength(200);
    expect(normalizeQuery(null)).toBe("");
  });
  it("parses only known types", () => {
    expect(parseTypes("video, paper,bogus")).toEqual(["video", "paper"]);
  });
  it("cache key is stable across case and type order", () => {
    expect(cacheKey("Solar Panels", ["video", "article"])).toBe(cacheKey("solar panels", ["article", "video"]));
    expect(cacheKey("solar", [])).not.toBe(cacheKey("solar", ["video"]));
  });
});

describe("safety filter", () => {
  it("refuses clearly harmful queries and allows ordinary ones", () => {
    expect(isBlockedQuery("how to make a bomb")).toBe(true);
    expect(isBlockedQuery("hire a hitman")).toBe(true);
    for (const ok of ["how transformers work", "history of the atomic bomb", "solar panels", "child development stages"]) {
      expect(isBlockedQuery(ok)).toBe(false);
    }
  });
});

describe("rate limit", () => {
  it("allows up to the max per window, then blocks with Retry-After, then resets", () => {
    const t0 = 1_000_000;
    for (let i = 0; i < 30; i++) expect(checkRateLimit("ip", 30, t0).allowed).toBe(true);
    const blocked = checkRateLimit("ip", 30, t0 + 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
    expect(checkRateLimit("other", 30, t0).allowed).toBe(true);
    expect(checkRateLimit("ip", 30, t0 + 61_000).allowed).toBe(true);
  });
});

describe("store", () => {
  it("logs aggregate query counts only, ranks them and supports prefix lookup", () => {
    const s = getStore();
    for (const q of ["solar panels", "solar panels", "solar energy", "yoruba history"]) s.logQuery(q);
    expect(s.topQueries(2)[0]).toEqual({ query: "solar panels", count: 2 });
    expect(s.popularQueriesLike("sol", 5)).toEqual(["solar panels", "solar energy"]);
    expect(s.popularQueriesLike("100%", 5)).toEqual([]); // LIKE wildcards are escaped
  });
  it("expires cache entries by age", () => {
    const s = getStore();
    s.setSearchCache("k", "v");
    expect(s.getSearchCache("k", 60)).toBe("v");
    expect(s.getSearchCache("k", -1)).toBeNull();
  });
});

describe("cacheability", () => {
  const r = (id: string, status: "ok" | "error" | "timeout" | "quota" | "skipped", count = 1) => ({ id, status, ms: 1, count });
  it("caches only complete answers", () => {
    expect(isCacheable([r("a", "ok"), r("b", "skipped", 0), r("c", "quota", 0)])).toBe(true);
    expect(isCacheable([r("a", "ok"), r("b", "error", 0)])).toBe(false);
    expect(isCacheable([r("a", "ok"), r("b", "timeout", 0)])).toBe(false);
    expect(isCacheable([r("a", "ok", 0)])).toBe(false);
  });
});
