import type { ConnectorReport, Result, ResultType, SearchResponse } from "@/lib/types";
import { RESULT_TYPES } from "@/lib/types";
import { connectors as allConnectors } from "../connectors";
import type { Connector } from "../connectors/types";
import { getStore } from "../db/sqlite";
import { cacheKey, getCachedSearch, setCachedSearch } from "../services/cache";
import { applyCachedArchives } from "../services/wayback";
import { dedupe, type SourceList } from "./dedupe";
import { fanout } from "./fanout";
import { normalizeRaw } from "./normalize";
import { interleave } from "./rank";

export function groupCounts(results: Result[]): Record<ResultType, number> {
  const g = Object.fromEntries(RESULT_TYPES.map((t) => [t, 0])) as Record<ResultType, number>;
  for (const r of results) g[r.type] += 1;
  return g;
}

export function buildResponse(
  query: string,
  lists: SourceList[],
  reports: ConnectorReport[],
  cached: boolean,
): SearchResponse {
  const results = interleave(dedupe(lists), lists.map((l) => l.source));
  return { query, results, groups: groupCounts(results), connectors: reports, cached };
}

export interface SearchParams {
  query: string;
  types: ResultType[];
  limit: number;
  connectors?: Connector[];
  /** Bypass the cache read and overwrite the entry (used by the prewarm job). */
  fresh?: boolean;
  /** Set false to keep this run out of the popularity log (prewarm). Default true. */
  log?: boolean;
}

/** Non-streaming search: cache → fan out → normalize → dedupe → interleave → cache. */
export async function runSearch(p: SearchParams): Promise<SearchResponse> {
  const key = cacheKey(p.query, p.types);
  const hit = p.fresh ? null : getCachedSearch(key);
  if (hit) {
    if (p.log !== false) getStore().logQuery(p.query.toLowerCase());
    return limitResponse(hit, p, true);
  }

  const { reports, raws } = await fanout(p.connectors ?? allConnectors, p.query, { types: p.types, limit: 20 });
  // Preserve registry order so ties are deterministic.
  const order = (p.connectors ?? allConnectors).map((c) => c.id);
  const lists: SourceList[] = order
    .filter((id) => raws.has(id))
    .map((id) => ({ source: id, results: normalizeRaw(id, raws.get(id) ?? []) }));
  const filtered = filterTypes(lists, p.types);
  const full = buildResponse(p.query, filtered, sortReports(reports, order), false);

  // Only cache complete answers: a failed or timed-out source would otherwise be missing for the whole TTL.
  if (isCacheable(reports)) setCachedSearch(key, full);
  if (p.log !== false) getStore().logQuery(p.query.toLowerCase());
  return limitResponse(full, p, false);
}

export function filterTypes(lists: SourceList[], types: ResultType[]): SourceList[] {
  if (!types.length) return lists;
  const want = new Set(types);
  return lists.map((l) => ({ ...l, results: l.results.filter((r) => want.has(r.type)) }));
}

export function sortReports(reports: ConnectorReport[], order: string[]): ConnectorReport[] {
  return [...reports].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

function limitResponse(r: SearchResponse, p: SearchParams, cached: boolean): SearchResponse {
  // Network-free overlay of archived copies already discovered by earlier streaming enrichment.
  return { ...r, results: applyCachedArchives(r.results.slice(0, p.limit)), cached };
}

export function isCacheable(reports: ConnectorReport[]): boolean {
  const ran = reports.filter((r) => r.status !== "skipped");
  return ran.some((r) => r.status === "ok" && r.count > 0) && !ran.some((r) => r.status === "error" || r.status === "timeout");
}
