import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { DEVNET_GENESIS } from "@/lib/solana/devnetProofUpgrade";
import { createProbeRpcPreparation } from "@/lib/solana/devnetProofUpgradeProbeRpc";
import { enforceLaunchpadRateLimit } from "@/lib/partner/launchpad/apiHelpers";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store, must-revalidate" };

export async function GET(request: NextRequest) {
  const limited = await enforceLaunchpadRateLimit(request, "/api/devnet-proof-upgrade/probe-preparation", 10);
  if (limited) return limited;
  const raw = process.env.ABRAXAS_DEVNET_RPC_URL?.trim();
  let endpoint: URL;
  try {
    if (!raw) throw Error("Missing Devnet RPC");
    endpoint = new URL(raw);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash)
      throw Error("Invalid Devnet RPC");
  } catch {
    return NextResponse.json({ ok: false, reason: "rpc_not_configured" }, { status: 503, headers });
  }
  try {
    const prepare = createProbeRpcPreparation({ endpoints: [endpoint.toString()], expectedGenesis: DEVNET_GENESIS });
    const { blockhash, lastValidBlockHeight } = await prepare();
    return NextResponse.json({ ok: true, genesis: DEVNET_GENESIS, blockhash, lastValidBlockHeight }, { headers });
  } catch {
    return NextResponse.json({ ok: false, reason: "devnet_rpc_unavailable", retryable: true },
      { status: 503, headers });
  }
}
