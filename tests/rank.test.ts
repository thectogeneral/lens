import { describe, expect, it } from "vitest";
import { dedupe } from "@/server/pipeline/dedupe";
import { rankingConfig } from "@/server/pipeline/ranking.config";
import { diversify, engagementBoost, rank, recencyBoost, rrfScore } from "@/server/pipeline/rank";
import { mk } from "./fixtures";

const cfg = { ...rankingConfig, sourceWeights: {} };

describe("RRF", () => {
  it("is 1/(k+rank) summed across sources", () => {
    expect(rrfScore({ a: 1, b: 3 }, cfg)).toBeCloseTo(1 / 61 + 1 / 63, 10);
  });
  it("ranks a URL returned by two sources above a single-source #1", () => {
    const merged = dedupe([
      { source: "a", results: [mk({ url: "https://solo.com" }), mk({ url: "https://both.com" })] },
      { source: "b", results: [mk({ url: "https://other.com" }), mk({ url: "https://both.com" })] },
    ]);
    const out = rank(merged, "topic", { cfg, debug: true });
    expect(out[0]?.canonicalUrl).toBe("https://both.com");
    expect(out[0]?.scoreBreakdown?.rrf).toBeCloseTo(1 / 62 + 1 / 62, 10);
  });
});

describe("boosts", () => {
  it("engagement is capped and log scaled", () => {
    const big = engagementBoost(mk({ url: "https://a.com", engagement: { score: 1e9 } }), cfg);
    expect(big).toBeCloseTo(cfg.engagementMaxBoost, 10);
    const small = engagementBoost(mk({ url: "https://a.com", engagement: { score: 10 } }), cfg);
    expect(small).toBeGreaterThan(0);
    expect(small).toBeLessThan(big);
    expect(engagementBoost(mk({ url: "https://a.com" }), cfg)).toBe(0);
  });
  it("recency decays with age and applies only to time-sensitive queries", () => {
    const now = Date.parse("2026-01-01T00:00:00Z");
    const fresh = mk({ url: "https://a.com", publishedAt: "2026-01-01T00:00:00Z" });
    const old = mk({ url: "https://b.com", publishedAt: "2016-01-01T00:00:00Z" });
    expect(recencyBoost(fresh, now, cfg)).toBeCloseTo(cfg.recencyMaxBoost, 10);
    expect(recencyBoost(old, now, cfg)).toBeLessThan(recencyBoost(fresh, now, cfg) / 100);

    const merged = dedupe([{ source: "a", results: [old, fresh] }]);
    const evergreen = rank(merged, "how transformers work", { cfg, now, debug: true });
    expect(evergreen.every((r) => r.scoreBreakdown?.recency === 0)).toBe(true);
    const news = rank(merged, "latest transformers news", { cfg, now, debug: true });
    expect(news.some((r) => (r.scoreBreakdown?.recency ?? 0) > 0)).toBe(true);
  });
});

describe("diversity pass", () => {
  it("caps a domain at 3 within the top 15 and pushes overflow below", () => {
    const same = Array.from({ length: 6 }, (_, i) => mk({ url: `https://spam.com/${i}`, score: 100 - i }));
    const others = Array.from({ length: 14 }, (_, i) => mk({ url: `https://site${i}.com/p`, score: 50 - i }));
    const out = diversify([...same, ...others], cfg);
    const top = out.slice(0, 15);
    expect(top.filter((r) => r.canonicalUrl.includes("spam.com"))).toHaveLength(3);
    expect(out).toHaveLength(20);
    // demoted spam items still present, after the top 15
    expect(out.slice(15).filter((r) => r.canonicalUrl.includes("spam.com"))).toHaveLength(3);
  });
  it("is a no-op when nothing exceeds the cap", () => {
    const rs = Array.from({ length: 5 }, (_, i) => mk({ url: `https://s${i}.com` }));
    expect(diversify(rs, cfg).map((r) => r.url)).toEqual(rs.map((r) => r.url));
  });
});
