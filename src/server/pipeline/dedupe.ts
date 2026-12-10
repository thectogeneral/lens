import type { Result } from "@/lib/types";

export interface Merged {
  result: Result;
  /** 1-based rank of this URL in each connector's list. */
  ranks: Record<string, number>;
}

export interface SourceList {
  source: string;
  results: Result[];
}

/** Merge per-connector lists by canonical URL, accumulating sources and keeping the richest fields. */
export function dedupe(lists: SourceList[]): Merged[] {
  const byUrl = new Map<string, Merged>();
  for (const { source, results } of lists) {
    results.forEach((r, i) => {
      const rank = i + 1;
      const existing = byUrl.get(r.canonicalUrl);
      if (!existing) {
        byUrl.set(r.canonicalUrl, { result: { ...r, sources: [source] }, ranks: { [source]: rank } });
        return;
      }
      const m = existing.result;
      if (!m.sources.includes(source)) m.sources.push(source);
      if (r.type === "blog" && m.type === "article") m.type = "blog"; // the more specific label wins
      existing.ranks[source] = Math.min(existing.ranks[source] ?? Infinity, rank);
      if (r.snippet.length > m.snippet.length) m.snippet = r.snippet;
      m.thumbnail ??= r.thumbnail;
      m.publishedAt ??= r.publishedAt;
      m.author ??= r.author;
      if (r.engagement) {
        m.engagement = {
          score: max(m.engagement?.score, r.engagement.score),
          comments: max(m.engagement?.comments, r.engagement.comments),
          views: max(m.engagement?.views, r.engagement.views),
        };
      }
    });
  }
  return [...byUrl.values()];
}

function max(a: number | undefined, b: number | undefined): number | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return Math.max(a, b);
}
