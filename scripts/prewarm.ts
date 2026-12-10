/**
 * Nightly cache prewarm: re-runs the top N logged queries so popular searches stay instant.
 *
 *   pnpm prewarm            # top 20
 *   pnpm prewarm --top 50
 *
 * Cron example (03:15 daily):  15 3 * * *  cd /path/to/lens && pnpm prewarm >> prewarm.log 2>&1
 *
 * Note: each run spends real quota (YouTube costs ~101 units per query, Monid 1 call).
 * Keep N modest; exhausted connectors are skipped, never fatal.
 */
import { runSearch } from "../src/server/pipeline/search";
import { getStore } from "../src/server/db/sqlite";

function topArg(): number {
  const i = process.argv.indexOf("--top");
  const n = i >= 0 ? Number(process.argv[i + 1]) : 20;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 20;
}

async function main() {
  const top = getStore().topQueries(topArg());
  if (top.length === 0) {
    console.log("prewarm: query log is empty, nothing to do");
    return;
  }
  let ok = 0;
  for (const { query, count } of top) {
    const started = Date.now();
    try {
      const res = await runSearch({ query, types: [], limit: 100, fresh: true, log: false });
      const bad = res.connectors.filter((c) => c.status === "error" || c.status === "timeout").map((c) => c.id);
      console.log(`prewarm: "${query}" (${count}x) ${res.results.length} results in ${Date.now() - started}ms${bad.length ? ` [not cached, failed: ${bad.join(",")}]` : ""}`);
      ok++;
    } catch (e) {
      console.error(`prewarm: "${query}" failed:`, e instanceof Error ? e.message : e);
    }
  }
  console.log(`prewarm: done, ${ok}/${top.length} queries`);
}

main().then(() => process.exit(0));
