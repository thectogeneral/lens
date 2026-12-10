/** In-memory fixed-window per-key limiter (MVP). Keys are held only in memory and never logged. */
const WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, max = Number(process.env.RATE_LIMIT_PER_MIN) || 30, now = Date.now()) {
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    prune(now);
    return { allowed: true, retryAfter: 0 };
  }
  entry.count += 1;
  if (entry.count > max) return { allowed: false, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
  return { allowed: true, retryAfter: 0 };
}

function prune(now: number) {
  if (hits.size < 5000) return;
  for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
}

export function clientKey(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "local";
}

export function resetRateLimit() {
  hits.clear();
}
