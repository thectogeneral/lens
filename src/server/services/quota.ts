import { getStore } from "../db/sqlite";
import { QuotaError } from "../connectors/types";

export interface QuotaLimit {
  /** Max units per window; windows are "hour" and/or "day". */
  hour?: number;
  day?: number;
}

/** Declared budgets. Connectors without an entry are unmetered. */
export const QUOTA_LIMITS: Record<string, QuotaLimit> = {
  youtube: { day: 10_000 }, // units; search.list costs 100
  // Monid's free tier is 50/hour and 200/day shared across all its social tools, so one pool.
  monid: { hour: 50, day: 200 }, // calls
};

/** Connectors that draw from a shared pool report quota under the pool's name. */
export const quotaPool = (connectorId: string) => (connectorId.startsWith("monid-") ? "monid" : connectorId);

export const YOUTUBE_SEARCH_COST = 100;

function windows(now = new Date()) {
  // YouTube resets at midnight Pacific; using Pacific for the day window is a safe approximation for all.
  const pacificDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
  const hour = now.toISOString().slice(0, 13);
  return { day: `day:${pacificDay}`, hour: `hour:${hour}` };
}

export function quotaState(connectorId: string) {
  const connector = quotaPool(connectorId);
  const limit = QUOTA_LIMITS[connector];
  if (!limit) return null;
  const w = windows();
  const store = getStore();
  return {
    ...(limit.hour !== undefined && { hour: { used: store.getQuota(connector, w.hour), limit: limit.hour } }),
    ...(limit.day !== undefined && { day: { used: store.getQuota(connector, w.day), limit: limit.day } }),
  };
}

/** Reserve `cost` units or throw QuotaError. Call before the outbound request. */
export function consumeQuota(connector: string, cost = 1): void {
  const limit = QUOTA_LIMITS[connector];
  if (!limit) return;
  const w = windows();
  const store = getStore();
  if (limit.hour !== undefined && store.getQuota(connector, w.hour) + cost > limit.hour) throw new QuotaError();
  if (limit.day !== undefined && store.getQuota(connector, w.day) + cost > limit.day) throw new QuotaError();
  if (limit.hour !== undefined) store.addQuota(connector, w.hour, cost);
  if (limit.day !== undefined) store.addQuota(connector, w.day, cost);
}
