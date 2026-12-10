import { createHash } from "node:crypto";
import type { RawResult, Result } from "@/lib/types";
import { isPersonalBlog } from "@/lib/blog";
import { stripHtml } from "../services/http";

const TRACKING_PARAMS = /^(utm_.*|fbclid|gclid|dclid|msclkid|mc_cid|mc_eid|igshid|ref|ref_src|ref_url|spm|_ga|yclid)$/i;

export function canonicalizeUrl(input: string): string {
  let u: URL;
  try {
    u = new URL(input.trim());
  } catch {
    return input.trim();
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return input.trim();
  u.protocol = "https:"; // treat http/https as the same resource
  u.hash = "";
  u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
  if (u.port === "80" || u.port === "443") u.port = "";
  const params = [...u.searchParams.entries()]
    .filter(([k]) => !TRACKING_PARAMS.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  u.search = "";
  for (const [k, v] of params) u.searchParams.append(k, v);
  let out = u.toString();
  // strip trailing slash (including root) when no query string
  if (!u.search) out = out.replace(/\/+$/, "");
  else out = out.replace(/\/+\?/, "?");
  return out;
}

export function hashId(canonicalUrl: string): string {
  return createHash("sha1").update(canonicalUrl).digest("hex").slice(0, 16);
}

export function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function safeHttpUrl(u: string | undefined): string | undefined {
  if (!u) return undefined;
  try {
    const p = new URL(u);
    return p.protocol === "http:" || p.protocol === "https:" ? p.toString() : undefined;
  } catch {
    return undefined;
  }
}

function safeIso(d: string | undefined): string | undefined {
  if (!d) return undefined;
  const t = Date.parse(d);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** Convert one connector's raw list into Results, preserving rank order. Drops unusable entries. */
export function normalizeRaw(source: string, raws: RawResult[]): Result[] {
  const out: Result[] = [];
  for (const r of raws) {
    const url = safeHttpUrl(r.url);
    const title = stripHtml(r.title);
    if (!url || !title) continue;
    const canonicalUrl = canonicalizeUrl(url);
    out.push({
      id: hashId(canonicalUrl),
      url,
      canonicalUrl,
      title: truncate(title, 200),
      snippet: truncate(stripHtml(r.snippet), 300),
      type: r.type === "article" && isPersonalBlog(url) ? "blog" : r.type,
      source,
      sources: [source],
      publishedAt: safeIso(r.publishedAt),
      thumbnail: safeHttpUrl(r.thumbnail),
      author: r.author ? truncate(stripHtml(r.author), 100) : undefined,
      engagement: r.engagement,
    });
  }
  return out;
}
