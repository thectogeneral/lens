import { NextResponse, type NextRequest } from "next/server";
import { normalizeQuery } from "@/lib/query";
import { checkRateLimit, clientKey } from "@/server/services/ratelimit";
import { isBlockedQuery } from "@/server/services/safety";
import { suggest } from "@/server/services/suggest";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  // Typeahead fires per keystroke, so it gets its own, larger budget.
  const rl = checkRateLimit(`suggest:${clientKey(req.headers)}`, 120);
  if (!rl.allowed) {
    return NextResponse.json({ suggestions: [] }, { status: 429, headers: { "Retry-After": String(rl.retryAfter) } });
  }
  const q = normalizeQuery(req.nextUrl.searchParams.get("q"));
  if (q.length < 2 || isBlockedQuery(q)) return NextResponse.json({ suggestions: [] });
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(2000)]);
  return NextResponse.json({ suggestions: await suggest(q, signal) });
}
