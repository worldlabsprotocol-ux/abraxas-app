import "server-only";
import { isPartnerFlowUpstashConfigured } from "@/lib/partner/partnerFlowUpstashStore";

export function tokenTrustCheckDailyLimit(): number | null {
  const raw = process.env.TOKEN_TRUST_CHECK_DAILY_LIMIT?.trim() ?? "";
  const limit = Number(raw);
  return /^\d{1,4}$/.test(raw) && limit >= 1 && limit <= 1000 ? limit : null;
}

export function isTokenTrustCheckEnabled(): boolean {
  const plan = process.env.TOKEN_TRUST_CHECK_COINGECKO_API_PLAN?.trim().toLowerCase();
  return process.env.TOKEN_TRUST_CHECK_ENABLED === "1"
    && Boolean(process.env.TOKEN_TRUST_CHECK_COINGECKO_API_KEY?.trim())
    && (plan === "demo" || plan === "pro")
    && tokenTrustCheckDailyLimit() !== null
    && hasConfiguredSolanaRpc()
    && isPartnerFlowUpstashConfigured();
}

function hasConfiguredSolanaRpc(): boolean {
  try {
    const rpc = new URL(process.env.TOKEN_TRUST_CHECK_SOLANA_RPC_URL?.trim() ?? "");
    return rpc.protocol === "https:" && !rpc.username && !rpc.password;
  } catch {
    return false;
  }
}
