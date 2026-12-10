import type { Result } from "@/lib/types";
import type { Merged } from "./dedupe";

/**
 * Lens does not rank. Results are interleaved: round-robin across sources in
 * registry order, each source keeping the order it returned. A URL found by
 * several sources sits at its earliest position. No scoring of any kind.
 */
export function interleave(merged: Merged[], sourceOrder: string[]): Result[] {
  const slot = (m: Merged) => {
    let best = { rank: Infinity, src: Infinity };
    for (const [source, rank] of Object.entries(m.ranks)) {
      const src = sourceOrder.indexOf(source);
      if (rank < best.rank || (rank === best.rank && src < best.src)) best = { rank, src };
    }
    return best;
  };
  return merged
    .map((m, i) => ({ m, i, ...slot(m) }))
    .sort((a, b) => a.rank - b.rank || a.src - b.src || a.i - b.i)
    .map((x) => x.m.result);
}
