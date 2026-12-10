import { NextResponse } from "next/server";
import { connectors } from "@/server/connectors";
import { quotaState } from "@/server/services/quota";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({
    ok: true,
    connectors: connectors.map((c) => ({
      id: c.id,
      types: c.types,
      status: c.enabled() ? "configured" : "not configured",
      quota: quotaState(c.id),
    })),
  });
}
