import { z } from "zod";
import type { Result } from "@/lib/types";
import { getStore } from "../db/sqlite";
import { userAgent } from "../env";
import { robotsAllows } from "./robots";

const TTL_SECONDS = 7 * 24 * 3600;
const CHECK_TIMEOUT_MS = 2000;
/** The Wayback availability API is often slow; it only runs for links already confirmed dead. */
const LOOKUP_TIMEOUT_MS = 4000;
export const MAX_CONCURRENCY = 8;
/** Statuses that mean "gone" (404, 410) or "behind a wall" (401, 402, 403). */
const DEAD_STATUSES = new Set([401, 402, 403, 404, 410]);

const availSchema = z.object({
  archived_snapshots: z.object({ closest: z.object({ available: z.boolean().optional(), url: z.string().optional() }).optional() }),
});

/** Refuse to fetch loopback/private/link-local targets: search results are untrusted input. */
export function isPublicHttpUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal") || h.endsWith(".lan")) return false;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return false;
  }
  if (h.includes(":")) {
    if (h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith("::ffff:")) return false;
  }
  return true;
}

function withTimeout(parent: AbortSignal | undefined, ms: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(new Error("timeout")), ms);
  const onAbort = () => ctrl.abort(parent?.reason);
  parent?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: ctrl.signal,
    done: () => {
      clearTimeout(t);
      parent?.removeEventListener("abort", onAbort);
    },
  };
}

type Probe = { kind: "alive" } | { kind: "dead" } | { kind: "unknown" };

/** HEAD the URL (following up to 3 redirects, re-validating each hop). Timeouts are "unknown", not "dead". */
async function probe(url: string, parent?: AbortSignal): Promise<Probe> {
  const t = withTimeout(parent, CHECK_TIMEOUT_MS);
  try {
    let current = url;
    for (let hop = 0; hop < 4; hop++) {
      if (!isPublicHttpUrl(current)) return { kind: "unknown" };
      let res = await fetch(current, { method: "HEAD", redirect: "manual", signal: t.signal, headers: { "User-Agent": userAgent() } });
      if (res.status === 405 || res.status === 501) {
        res = await fetch(current, { method: "GET", redirect: "manual", signal: t.signal, headers: { "User-Agent": userAgent(), Range: "bytes=0-0" } });
        void res.body?.cancel();
      }
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return { kind: "alive" };
        current = new URL(loc, current).toString();
        continue;
      }
      return DEAD_STATUSES.has(res.status) ? { kind: "dead" } : { kind: "alive" };
    }
    return { kind: "alive" }; // redirect loop: don't claim it's dead
  } catch {
    if (t.signal.aborted) return { kind: "unknown" };
    return { kind: "dead" }; // DNS failure, refused connection, TLS error
  } finally {
    t.done();
  }
}

/**
 * Wayback Machine availability lookup. Returns an https snapshot URL, `null` when the
 * Archive answered that there is no snapshot, or `undefined` when the lookup itself failed.
 */
export async function lookupWayback(url: string, parent?: AbortSignal): Promise<string | null | undefined> {
  const t = withTimeout(parent, LOOKUP_TIMEOUT_MS);
  try {
    const res = await fetch(`https://archive.org/wayback/available?url=${encodeURIComponent(url)}`, {
      signal: t.signal,
      headers: { "User-Agent": userAgent(), Accept: "application/json" },
    });
    if (!res.ok) return undefined;
    const closest = availSchema.parse(await res.json()).archived_snapshots.closest;
    return closest?.available && closest.url ? closest.url.replace(/^http:/, "https:") : null;
  } catch {
    return undefined;
  } finally {
    t.done();
  }
}

/** Check one URL; returns its archived copy if it is dead and one exists. Caches the outcome for 7 days. */
export async function archiveFor(url: string, signal?: AbortSignal): Promise<string | null> {
  const store = getStore();
  const hit = store.getWayback(url, TTL_SECONDS);
  if (hit) return hit.dead ? hit.archivedUrl : null;

  if (!isPublicHttpUrl(url)) return null;
  const rt = withTimeout(signal, CHECK_TIMEOUT_MS);
  let allowed = false;
  try {
    allowed = await robotsAllows(url, rt.signal);
  } finally {
    rt.done();
  }
  if (!allowed) return null; // not permitted (or unknowable): make no direct request

  const p = await probe(url, signal);
  if (p.kind === "unknown") return null; // don't cache inconclusive checks
  if (p.kind === "alive") {
    store.setWayback(url, null, false);
    return null;
  }
  const archived = await lookupWayback(url, signal);
  if (archived === undefined) return null; // lookup failed: inconclusive, try again later
  store.setWayback(url, archived, true);
  return archived;
}

/** Cheap, network-free: attach archived copies already known from the cache. */
export function applyCachedArchives(results: Result[]): Result[] {
  const store = getStore();
  return results.map((r) => {
    if (r.type !== "article") return r;
    const hit = store.getWayback(r.url, TTL_SECONDS);
    return hit?.dead && hit.archivedUrl ? { ...r, archivedUrl: hit.archivedUrl } : r;
  });
}

/** Enrich article results lazily with bounded concurrency; calls onFound as each archived copy is discovered. */
export async function enrichWithArchives(
  results: Result[],
  onFound: (r: Result, archivedUrl: string) => void,
  signal?: AbortSignal,
  maxItems = 30,
): Promise<void> {
  const targets = results.filter((r) => r.type === "article" && !r.archivedUrl).slice(0, maxItems);
  let next = 0;
  async function worker() {
    while (next < targets.length && !signal?.aborted) {
      const r = targets[next++]!;
      try {
        const archived = await archiveFor(r.url, signal);
        if (archived) onFound(r, archived);
      } catch {
        /* enrichment is best-effort */
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENCY, targets.length) }, worker));
}
