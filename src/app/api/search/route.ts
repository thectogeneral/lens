import { NextResponse, type NextRequest } from "next/server";
import { normalizeQuery, parseTypes } from "@/lib/query";
import { runSearch } from "@/server/pipeline/search";
import { checkRateLimit, clientKey } from "@/server/services/ratelimit";
import { SAFETY_MESSAGE, isBlockedQuery } from "@/server/services/safety";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rl = checkRateLimit(clientKey(req.headers));
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many searches. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }
  const sp = req.nextUrl.searchParams;
  const query = normalizeQuery(sp.get("q"));
  if (!query) return NextResponse.json({ error: "missing_query", message: "Enter a topic to search." }, { status: 400 });
  if (isBlockedQuery(query)) return NextResponse.json({ error: "blocked", message: SAFETY_MESSAGE }, { status: 422 });
  const types = parseTypes(sp.get("types"));
  const limit = Math.min(200, Math.max(1, Number(sp.get("limit")) || 40));
  return NextResponse.json(await runSearch({ query, types, limit }));
}
