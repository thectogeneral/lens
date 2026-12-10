import type { Result } from "@/lib/types";
import { domainOf } from "@/lib/query";
import { env } from "../env";
import type { Merged } from "./dedupe";
import { rankingConfig, type RankingConfig } from "./ranking.config";

export function rrfScore(ranks: Record<string, number>, cfg: RankingConfig = rankingConfig): number {
  let s = 0;
  for (const [source, rank] of Object.entries(ranks)) {
    s += (cfg.sourceWeights[source] ?? 1) / (cfg.rrfK + rank);
  }
  return s;
}

export function engagementBoost(r: Result, cfg: RankingConfig = rankingConfig): number {
  const e = r.engagement;
  if (!e) return 0;
  const raw = (e.score ?? 0) + (e.comments ?? 0) * 2 + (e.views ?? 0) / 1000;
  if (raw <= 0) return 0;
  const norm = Math.min(1, Math.log10(1 + raw) / Math.log10(1 + cfg.engagementSaturation));
  return norm * cfg.engagementMaxBoost;
}

export function recencyBoost(r: Result, now: number, cfg: RankingConfig = rankingConfig): number {
  if (!r.publishedAt) return 0;
  const ageDays = Math.max(0, (now - Date.parse(r.publishedAt)) / 86_400_000);
  if (Number.isNaN(ageDays)) return 0;
  return cfg.recencyMaxBoost * Math.pow(0.5, ageDays / cfg.recencyHalfLifeDays);
}

/**
 * Cap how many results one domain can take in the top N. Overflow items are
 * pushed below the top N, preserving relative order.
 */
export function diversify(results: Result[], cfg: RankingConfig = rankingConfig): Result[] {
  const { topN, maxPerDomain } = cfg.diversity;
  const counts = new Map<string, number>();
  const head: Result[] = [];
  const deferred: Result[] = [];
  for (const r of results) {
    if (head.length >= topN) {
      deferred.push(r);
      continue;
    }
    const d = domainOf(r.canonicalUrl);
    const c = counts.get(d) ?? 0;
    if (c >= maxPerDomain) {
      deferred.push(r);
      continue;
    }
    counts.set(d, c + 1);
    head.push(r);
  }
  return [...head, ...deferred];
}

/** Hook for an optional embedding re-rank later. Intentionally a no-op. */
export function rerank(results: Result[], query: string): Result[] {
  void query;
  return results;
}

export interface RankOptions {
  now?: number;
  cfg?: RankingConfig;
  debug?: boolean;
}

export function rank(merged: Merged[], query: string, opts: RankOptions = {}): Result[] {
  const cfg = opts.cfg ?? rankingConfig;
  const now = opts.now ?? Date.now();
  const debug = opts.debug ?? env.isDev;
  const timeSensitive = cfg.timeSensitivePattern.test(query);

  const scored = merged.map(({ result, ranks }) => {
    const rrf = rrfScore(ranks, cfg);
    const eng = engagementBoost(result, cfg);
    const rec = timeSensitive ? recencyBoost(result, now, cfg) : 0;
    const r: Result = { ...result, score: rrf + eng + rec };
    if (debug) r.scoreBreakdown = { rrf, engagement: eng, recency: rec };
    return r;
  });
  scored.sort((a, b) => b.score - a.score || a.canonicalUrl.localeCompare(b.canonicalUrl));
  return rerank(diversify(scored, cfg), query);
}
