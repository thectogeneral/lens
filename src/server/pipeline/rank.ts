import type { Result } from "@/lib/types";
import type { Merged } from "./dedupe";

/**
 * Lens does not rank. Results are interleaved: round-robin across sources in
 * registry order, each source keeping the order it returned. A URL found by
 * several sources sits at its earliest position. No scoring of any kind.
 *
 * Personal blogs are deliberately favoured: a blog at source-rank N is slotted
 * as if it were at rank N * BLOG_WEIGHT, so blogs fill the top of the list
 * about twice as densely as other types. Each source still keeps its own order.
 */
const BLOG_WEIGHT = 0.5;

export function interleave(merged: Merged[], sourceOrder: string[]): Result[] {
  const slot = (m: Merged) => {
    const w = m.result.type === "blog" ? BLOG_WEIGHT : 1;
    let best = { rank: Infinity, src: Infinity };
    for (const [source, rank] of Object.entries(m.ranks)) {
      const src = sourceOrder.indexOf(source);
      const r = rank * w;
      if (r < best.rank || (r === best.rank && src < best.src)) best = { rank: r, src };
    }
    return best;
  };
  return merged
    .map((m, i) => ({ m, i, ...slot(m) }))
    .sort((a, b) => a.rank - b.rank || a.src - b.src || a.i - b.i)
    .map((x) => x.m.result);
}
