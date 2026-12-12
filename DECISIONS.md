# Decisions and deviations from the brief

Each entry: what differs from the brief (or what the brief left open), and why.

## Verified against live docs/APIs
- **Monid free tier is shared, not per platform.** The registry (`api.monid.ai/public/v1/...`) says 50/hour and 200/day *shared* by the Instagram, YouTube, TikTok, X, Reddit and LinkedIn tools, per workspace. Reddit and TikTok therefore draw from one `monid` quota pool (`services/quota.ts`), not two.
- **Monid call shape.** `POST https://api.monid.ai/v1/run`, Bearer key, body `{provider:"sft", endpoint:"/free/reddit/search"|"/free/tiktok/search", maxCost:0, input:{body,queryParams,pathParams}}`. `maxCost: 0` guarantees we can never spend money. **Unverified:** the body field name (`query`) and the output container shape need a key to inspect, so `extractItems` accepts an array or the first array-valued field and Zod-validates each item. A 404 means "no match" per the docs and returns `[]`. Test with a real key before relying on it.
- **OpenAlex** now has a small shared free budget without a key. We send `mailto=CONTACT_EMAIL` and an optional `OPENALEX_API_KEY` if set.
- **Hacker News** results link to the HN thread (type discussion), not the submitted article, so the Discussions tab is useful. The article itself is expected to arrive via SearXNG and dedupe naturally.

## Tooling
- **TypeScript 6, not 7.** typescript-eslint does not support TS 7 yet, so `pnpm lint` crashed.
- **better-sqlite3** behind a `Store` interface (`db/store.ts`); Postgres can replace `db/sqlite.ts`.
- **Dev server port.** Port 3000 was taken on the dev machine; `pnpm dev` uses Next's default, run `pnpm exec next dev -p 3100` if needed.

## Ranking removed, blogs added (change request)
- **No ranking.** RRF, engagement/recency boosts, the per-domain diversity pass, `ranking.config.ts`, `score`/`scoreBreakdown` and the `rerank()` hook were removed. Results are **interleaved** round-robin across sources in registry order (`pipeline/rank.ts`). Streaming snapshots re-interleave as sources arrive, so items can shift position while loading. Cache keys are versioned (`v2|`) so old ranked entries are not served.
- **Why blogs were missing:** no source targeted them, and SearXNG's upstream engines favour large publishers.
- **Blogs:** new `blog` result type and Blogs tab. Marginalia Search (`api2.marginalia-search.com`, `API-Key` header; the old `api.marginalia.nu/public/...` is deprecated). The shared key `public` is rate-limited (429/503 shows as a failed source). Results are CC-BY-NC-SA 4.0, so this is for non-commercial use; check Marginalia's terms before commercial use. SearXNG article results are retagged `blog` by a host/path heuristic (`lib/blog.ts`): known blog platforms (Substack, Medium, WordPress, GitHub Pages, ...) and `blog.` subdomains, excluding a short list of big companies. `/blog/` paths are intentionally not used because company blogs (e.g. pluralsight.com/blog) would match. A personal blog on its own domain is only found via Marginalia, not by this heuristic.

## Pipeline
- **Quota is windowed counters, not token buckets.** Fixed budgets (YouTube 10,000 units/day, Monid 50/h, 200/day) are exactly what counters model. YouTube costs 101 units per search (100 `search.list` + 1 `videos.list` for view counts). The day window uses Pacific time (YouTube's reset).
- **Only complete answers are cached.** A response is cached only if no connector errored or timed out (quota/skipped are fine). Otherwise one flaky source would be missing for 24h. Cost: a persistently flaky source means that query is never cached.
- **Cache stores the full interleaved list**; `limit` is applied on read. The key is `sha1(lowercased query + sorted types)`.
- **http and https dedupe together** (canonical URLs use https).
- **Stack Exchange** searches one site (`STACKEXCHANGE_SITE`, default stackoverflow) to protect the 300 requests/day keyless quota. Non-programming topics will get weak results from it.
- **Internet Archive** is the slowest source (1 to 3.5s) and sometimes hits the 3.5s default timeout. Streaming hides this; the non-streaming `/api/search` waits for it.
- **Suggestions** use popular logged queries plus Wikipedia `opensearch` titles. The old Wikipedia "related" REST endpoint is retired, so `morelike:` related-article suggestions were left out.

## Archive fallback
- Dead means HEAD status 404, 410, 401, 402, 403, or a network failure (DNS, refused, TLS). **Timeouts are inconclusive**, never marked dead, never cached. A failed Wayback lookup is also uncached.
- The Wayback availability lookup gets a **4s timeout** (HEAD check stays 2s): that API is often slow and only runs for confirmed-dead links.
- HEAD checks honour **robots.txt** (own parser, 1h cache; unreachable or 5xx robots means no request) and refuse loopback/private/link-local targets (SSRF guard, redirects re-validated). DNS-rebinding is not handled.
- Only `article` results are checked (top 30 per search), 8 concurrent.
- `/api/search` (non-streaming) never does network enrichment; it only overlays archive links already cached by streaming.

## Safety and privacy
- The query filter is a short regex list, a coarse first line, not moderation.
- Query log stores normalized text + count only. IPs live only in the in-memory rate limiter. The limiter trusts `X-Forwarded-For`, so deploy behind a proxy that sets it.

## UI
- First paint is server-rendered (shell, header, tabs, skeletons); results then stream in client-side. `reference` results appear in All and the top one is the Start here card; there is no separate tab for them.
- Score breakdown is shown on cards in development only.
- Not implemented (per brief): embedding re-rank (hook `rerank()` exists in `pipeline/rank.ts`), crawler, AI summaries.

## More personal blogs, newsletters and personal sites
- New blog sources: **Substack** post search (`https://substack.com/api/v1/post/search?query=&page=0&includePlatformResults=true`, keyless) and **DEV** (`https://dev.to/api/articles/search?q=&per_page=`, keyless). Neither is an officially documented, stable contract: Substack's endpoint is undocumented (found by probing the live API) and DEV's search endpoint belongs to its V0 beta API (the server says so in a `warning` header). Schemas are lenient and a break only marks that source as errored. Hashnode was probed and skipped: its GraphQL endpoint did not answer unauthenticated queries as expected.
- **`searxng-blogs`**: a second SearXNG connector whose query is `q ("my thoughts" OR newsletter OR "personal blog")`, which surfaces far more personal sites than the plain query. Results become `blog` only if the URL looks like one (`lib/blog.ts`), so it is a nudge, not a guarantee.
- `lib/blog.ts` also recognises beehiiv, buttondown, mataroa, micro.blog, hey.com, typepad, weebly, wixsite, squarespace, svbtle, neocities, omg.lol, `*.blog` and `newsletter.*` hosts.
- **Deliberate bias toward blogs**: in the interleave, a blog at source-rank N is placed as if at rank N*0.5, so blogs are about twice as dense near the top. This is a type preference, not relevance scoring; each source still keeps its own order. Cache key prefix bumped to v3.
- SearXNG load: every page is a request to upstream engines, and bursts got DuckDuckGo (CAPTCHA), Google CSE (too many requests) and Mojeek (access denied) blocked. Page counts were cut to 2 (web) and 1 (blogs), and `suspended_times` in `searxng/settings.yml` is 5 minutes instead of the 24h default.
- More newsletters and people's own domains (second round):
  - **`hn-blogs`**: Hacker News (Algolia) stories, but linking to the submitted article and keeping only URLs on sites that are not big platforms, publishers, companies' docs or gov/edu (`isIndependentSite` in `lib/blog.ts`). This is the main source of posts on personal domains (e.g. seangoedecke.com, robertheaton.com). The exclusion list is heuristic: small company blogs still get through.
  - **`wordpress`**: WordPress.com Reader search (`https://public-api.wordpress.com/rest/v1.1/read/search?q=&number=`, keyless). Relevance is loose. Measured 3.8–5.8s per request, so connectors can now set `minTimeoutMs` (WordPress: 7s); everything else keeps the 3.5s default.
  - **`searxng-newsletters`**: SearXNG query restricted with `site:` to beehiiv, buttondown, ghost.io, bearblog.dev, mataroa.blog, micro.blog, substack.com and wordpress.com (1 page).
  - Substack now fetches 2 result pages (second best-effort). Cache key prefix v4.
  - Upstream load: a search now sends 4 SearXNG requests (web ×2, blogs, newsletters). If engines get CAPTCHA'd again, drop the web page count to 1 first.

## Timeouts and empty SearXNG answers
- Default connector timeout raised from 3.5s to **5s** (`CONNECTOR_TIMEOUT_MS`). With 13+ sources in parallel, Substack, OpenAlex, Stack Exchange and Internet Archive regularly crossed 3.5s; results stream in as each source finishes, so a longer ceiling does not delay early results.
- SearXNG: `outgoing.request_timeout` is 4s and the SearXNG connectors have a 5.5s floor, so SearXNG can return whatever its engines produced instead of being cut off by Lens first.
- SearXNG returns HTTP 200 with zero results when all its engines time out or are CAPTCHA'd. That case (empty results and non-empty `unresponsive_engines`) is now an **error**, so it is not cached and shows as a failed source instead of a silent "nothing found".

