# Lens

A live meta-search engine for learning any topic. Each query fans out in parallel to existing sources (SearXNG, Marginalia for personal blogs, Wikipedia, Hacker News, YouTube, Stack Exchange, Internet Archive, OpenAlex, Reddit/TikTok via Monid), then normalizes, dedupes and interleaves the results (Lens does not rank). Nothing is crawled or stored beyond a cache and an aggregate query log.

## Setup

```bash
pnpm install
cp .env.example .env      # edit as needed
docker compose up -d      # SearXNG on http://localhost:8888
pnpm dev                  # http://localhost:3000
```

Only SearXNG is needed; Wikipedia, Hacker News, Stack Exchange, Internet Archive and OpenAlex work without keys. YouTube and Monid light up when their keys are set. `GET /api/health` shows what is configured and quota use.

| Variable | Purpose |
|---|---|
| `SEARXNG_URL` | Your SearXNG (JSON format must be enabled; `searxng/settings.yml` does this) |
| `YOUTUBE_API_KEY` | Enables YouTube (10,000 units/day; each search costs 101) |
| `MONID_API_KEY` | Enables Reddit and TikTok via Monid free tools (50/h, 200/day shared) |
| `CONTACT_EMAIL` | Put in the User-Agent / OpenAlex polite pool |
| `CONNECTOR_TIMEOUT_MS` | Per-connector timeout (default 5000; SearXNG gets at least 5500, WordPress 7000) |
| `CACHE_TTL_SECONDS` | Search cache TTL (default 86400) |
| `MARGINALIA_API_KEY`, `STACKEXCHANGE_KEY`, `STACKEXCHANGE_SITE`, `OPENALEX_API_KEY`, `DATABASE_PATH`, `RATE_LIMIT_PER_MIN` | Optional |

## Scripts

`pnpm typecheck` · `pnpm lint` · `pnpm test` · `pnpm build` · `pnpm prewarm --top 20` (re-runs top logged queries; schedule nightly with cron, mind YouTube quota).

## API

- `GET /api/search?q=&types=article,video&limit=40` → `{query, results, groups, connectors, cached}`
- `GET /api/search/stream?q=` → SSE: `start`, `results` (snapshot per finished source), `archive` (dead-link copies), `done`
- `GET /api/suggest?q=` · `GET /api/health`

## Add a connector

Create `src/server/connectors/mysource.ts`:

```ts
import { z } from "zod";
import { getJson } from "../services/http";
import type { Connector } from "./types";

const schema = z.object({ hits: z.array(z.object({ url: z.string(), title: z.string() })) });

export const mysource: Connector = {
  id: "mysource",
  types: ["article"],
  enabled: () => Boolean(process.env.MYSOURCE_KEY), // or true if keyless
  async search(q, opts, signal) {
    const data = await getJson(`https://api.example.com/s?q=${encodeURIComponent(q)}`, schema, signal);
    return data.hits.slice(0, opts.limit).map((h) => ({ url: h.url, title: h.title, type: "article" as const }));
  },
};
```

Then add it to `connectors` in `connectors/index.ts` and a label in `lib/format.ts`. For metered APIs call `consumeQuota()` and add a limit in `services/quota.ts`.

## Ordering (no ranking)

Lens does not score or rank. Results are interleaved round-robin across sources, each source keeping the order it returned; a URL several sources return appears once at its earliest slot. Personal blogs come from Marginalia (set `MARGINALIA_API_KEY` for a free personal key; the shared `public` key is often rate-limited) and from SearXNG results on known blog hosts/paths (`src/lib/blog.ts`). Marginalia results are CC-BY-NC-SA 4.0.

## Known limits

- Monid body/output shapes are unverified without a key (see DECISIONS.md).
- Internet Archive and Hacker News latency varies; slow sources time out rather than block.
- Stack Exchange searches one site; English only; no accounts, crawler or AI summaries (extension point: the connector registry).
- SQLite + in-memory rate limiting suit one instance; swap the `Store` interface for Postgres/Redis to scale.
- The safety filter is a small keyword list.
