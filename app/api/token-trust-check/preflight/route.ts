/**
 * Preview-only Token Trust Check enablement diagnostics.
 * Returns booleans / non-secret metadata only — never secrets.
 */
import { NextResponse } from "next/server";
import { getTokenTrustCheckEnablementDiagnostics } from "@/lib/tokenTrustCheck/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview") {
    return NextResponse.json(
      { error: "Token Trust preflight is Preview-only." },
      { status: 404 },
    );
  }
  const diagnostics = getTokenTrustCheckEnablementDiagnostics();
  return NextResponse.json(diagnostics, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
