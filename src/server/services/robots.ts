import { userAgent } from "../env";

/** Minimal robots.txt support for the few direct page requests Lens makes (link checks). */
interface Rule {
  allow: boolean;
  pattern: RegExp;
  length: number;
}

const TTL_MS = 60 * 60 * 1000;
const cache = new Map<string, { rules: Rule[] | null; at: number }>();
const PRODUCT = "lensmetasearch";

function toRegex(path: string): RegExp {
  const anchored = path.endsWith("$");
  const body = (anchored ? path.slice(0, -1) : path).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

export function parseRobots(text: string): Rule[] {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let cur: { agents: string[]; rules: Rule[] } | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase();
    const value = m[2]!.trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if ((key === "allow" || key === "disallow") && cur) {
      lastWasAgent = false;
      if (value) cur.rules.push({ allow: key === "allow", pattern: toRegex(value), length: value.length });
    } else {
      lastWasAgent = false;
    }
  }
  const specific = groups.find((g) => g.agents.some((a) => a !== "*" && PRODUCT.includes(a)));
  const star = groups.find((g) => g.agents.includes("*"));
  return (specific ?? star)?.rules ?? [];
}

export function isAllowedByRules(rules: Rule[], pathAndQuery: string): boolean {
  let best: Rule | null = null;
  for (const r of rules) {
    if (r.pattern.test(pathAndQuery) && (!best || r.length > best.length || (r.length === best.length && r.allow))) best = r;
  }
  return best ? best.allow : true;
}

/** True only when we positively know a direct request is permitted. Unreachable/5xx robots.txt → false. */
export async function robotsAllows(url: string, signal: AbortSignal): Promise<boolean> {
  const u = new URL(url);
  const origin = u.origin;
  let entry = cache.get(origin);
  if (!entry || Date.now() - entry.at > TTL_MS) {
    let rules: Rule[] | null = null;
    try {
      const res = await fetch(`${origin}/robots.txt`, { signal, headers: { "User-Agent": userAgent() }, redirect: "follow" });
      if (res.ok) rules = parseRobots((await res.text()).slice(0, 500_000));
      else if (res.status >= 400 && res.status < 500) rules = []; // no robots file: everything allowed
    } catch {
      rules = null;
    }
    entry = { rules, at: Date.now() };
    if (rules !== null) cache.set(origin, entry); // never cache an inconclusive fetch
    if (cache.size > 2000) cache.clear();
  }
  if (entry.rules === null) return false;
  return isAllowedByRules(entry.rules, u.pathname + u.search);
}

export function clearRobotsCache() {
  cache.clear();
}
