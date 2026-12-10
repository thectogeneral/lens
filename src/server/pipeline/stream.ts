import type { ConnectorReport, RawResult, Result, ResultType, SearchResponse } from "@/lib/types";
import { connectors as allConnectors } from "../connectors";
import type { Connector } from "../connectors/types";
import { getStore } from "../db/sqlite";
import { env } from "../env";
import { cacheKey, getCachedSearch, setCachedSearch } from "../services/cache";
import { applyCachedArchives, enrichWithArchives } from "../services/wayback";
import { runConnector } from "./fanout";
import { normalizeRaw } from "./normalize";
import { buildResponse, filterTypes, isCacheable, sortReports } from "./search";

export type StreamEvent =
  | { event: "start"; data: { query: string; connectors: string[] } }
  | { event: "results"; data: Pick<SearchResponse, "results" | "groups" | "connectors" | "cached"> & { final: boolean } }
  | { event: "archive"; data: { id: string; archivedUrl: string } }
  | { event: "done"; data: { count: number; cached: boolean } };

export interface StreamParams {
  query: string;
  types: ResultType[];
  limit: number;
  signal?: AbortSignal;
  connectors?: Connector[];
  /** Skip the lazy archive-fallback pass (tests). */
  enrich?: boolean;
}

/** Tiny async queue so connector completions can be consumed in order of arrival. */
function channel<T>() {
  const items: T[] = [];
  let wake: (() => void) | null = null;
  return {
    push(v: T) {
      items.push(v);
      wake?.();
    },
    async next(): Promise<T> {
      while (items.length === 0) await new Promise<void>((r) => (wake = r));
      wake = null;
      return items.shift() as T;
    },
  };
}

/**
 * Streaming search. Yields a `results` snapshot each time a connector finishes
 * (so the fastest source shows first, then merged re-ranks), then `archive`
 * enrichments, then `done`.
 */
export async function* streamSearch(p: StreamParams): AsyncGenerator<StreamEvent> {
  const registry = p.connectors ?? allConnectors;
  const order = registry.map((c) => c.id);
  const key = cacheKey(p.query, p.types);
  const wanted = p.types.length ? new Set(p.types) : null;
  const active = registry.filter((c) => c.enabled() && (!wanted || c.types.some((t) => wanted.has(t))));

  yield { event: "start", data: { query: p.query, connectors: active.map((c) => c.id) } };
  getStore().logQuery(p.query.toLowerCase());

  let finalResults: Result[];
  let cached = false;

  const hit = getCachedSearch(key);
  if (hit) {
    cached = true;
    finalResults = applyCachedArchives(hit.results).slice(0, p.limit);
    yield { event: "results", data: { results: finalResults, groups: hit.groups, connectors: hit.connectors, cached: true, final: true } };
  } else {
    const ch = channel<{ c: Connector; report: ConnectorReport; raws: RawResult[] }>();
    const reports: ConnectorReport[] = registry
      .filter((c) => !active.includes(c))
      .map((c) => ({ id: c.id, status: "skipped" as const, ms: 0, count: 0 }));
    const raws = new Map<string, RawResult[]>();

    for (const c of active) {
      void runConnector(c, p.query, 20, env.timeoutMs, p.signal).then((out) => ch.push({ c, ...out }));
    }

    let settled = 0;
    let latest: SearchResponse | null = null;
    while (settled < active.length) {
      const { c, report, raws: r } = await ch.next();
      settled++;
      raws.set(c.id, r);
      reports.push(report);
      if (p.signal?.aborted) return;
      const lists = filterTypes(
        order.filter((id) => raws.has(id)).map((id) => ({ source: id, results: normalizeRaw(id, raws.get(id) ?? []) })),
        p.types,
      );
      latest = buildResponse(p.query, lists, sortReports(reports, order), false);
      const final = settled === active.length;
      yield {
        event: "results",
        data: { results: latest.results.slice(0, p.limit), groups: latest.groups, connectors: latest.connectors, cached: false, final },
      };
    }
    if (!latest) {
      latest = buildResponse(p.query, [], sortReports(reports, order), false);
      yield { event: "results", data: { results: [], groups: latest.groups, connectors: latest.connectors, cached: false, final: true } };
    }
    if (isCacheable(reports)) setCachedSearch(key, latest);
    finalResults = latest.results.slice(0, p.limit);
  }

  if (p.enrich !== false) {
    const found = channel<{ id: string; archivedUrl: string } | null>();
    const work = enrichWithArchives(finalResults, (r, archivedUrl) => found.push({ id: r.id, archivedUrl }), p.signal).then(() => found.push(null));
    for (;;) {
      const item = await found.next();
      if (!item) break;
      yield { event: "archive", data: item };
    }
    await work;
  }
  yield { event: "done", data: { count: finalResults.length, cached } };
}
