import type { ConnectorReport, RawResult, ResultType } from "@/lib/types";
import { env } from "../env";
import type { Connector } from "../connectors/types";
import { QuotaError } from "../connectors/types";

export interface FanoutOptions {
  limit?: number;
  timeoutMs?: number;
  types?: ResultType[];
  /** Called as soon as each connector settles. */
  onSettled?: (report: ConnectorReport, raws: RawResult[], connector: Connector) => void;
}

/** Run one connector with its own timeout. Never throws. */
export async function runConnector(
  c: Connector,
  q: string,
  limit: number,
  timeoutMs: number,
  parent?: AbortSignal,
): Promise<{ report: ConnectorReport; raws: RawResult[] }> {
  const start = Date.now();
  const ctrl = new AbortController();
  const ms = Math.max(timeoutMs, c.minTimeoutMs ?? 0);
  const timer = setTimeout(() => ctrl.abort(new Error("timeout")), ms);
  const onParentAbort = () => ctrl.abort(parent?.reason);
  parent?.addEventListener("abort", onParentAbort, { once: true });
  const done = (status: ConnectorReport["status"], raws: RawResult[] = []) => ({
    report: { id: c.id, status, ms: Date.now() - start, count: raws.length },
    raws,
  });
  try {
    const raws = await c.search(q, { limit }, ctrl.signal);
    return done("ok", raws);
  } catch (err) {
    if (err instanceof QuotaError) return done("quota");
    if (ctrl.signal.aborted) return done("timeout");
    return done("error");
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", onParentAbort);
  }
}

/** Fan out to all enabled connectors in parallel; one failure never breaks the rest. */
export async function fanout(
  connectors: Connector[],
  q: string,
  opts: FanoutOptions = {},
): Promise<{ reports: ConnectorReport[]; raws: Map<string, RawResult[]> }> {
  const limit = opts.limit ?? 20;
  const timeoutMs = opts.timeoutMs ?? env.timeoutMs;
  const wanted = opts.types?.length ? new Set(opts.types) : null;
  const active = connectors.filter((c) => c.enabled() && (!wanted || c.types.some((t) => wanted.has(t))));

  const raws = new Map<string, RawResult[]>();
  const reports: ConnectorReport[] = [];

  for (const c of connectors) {
    if (!active.includes(c)) reports.push({ id: c.id, status: "skipped", ms: 0, count: 0 });
  }

  await Promise.allSettled(
    active.map(async (c) => {
      const out = await runConnector(c, q, limit, timeoutMs);
      raws.set(c.id, out.raws);
      reports.push(out.report);
      opts.onSettled?.(out.report, out.raws, c);
    }),
  );
  return { reports, raws };
}
