import "server-only";
import { isPartnerFlowUpstashConfigured } from "@/lib/partner/partnerFlowUpstashStore";

import { DEMO_SUPABASE_PROJECT_REF } from "@/lib/supabase/projectRefs";

/**
 * Git refs allowed to use the Preview-only PostgreSQL Token Trust quota.
 * Production and Demo never satisfy VERCEL_ENV=preview, so they cannot use this path.
 */
export const TOKEN_TRUST_POSTGRES_PREVIEW_GIT_REFS = Object.freeze([
  "codex/token-trust-check-preview",
  "hackathon/coingecko-consumer-ttc",
] as const);

export function isTokenTrustPostgresPreviewGitRef(ref: string | undefined): boolean {
  return (TOKEN_TRUST_POSTGRES_PREVIEW_GIT_REFS as readonly string[]).includes(ref?.trim() ?? "");
}

export function tokenTrustQuotaProvider() {
  const provider = process.env.TOKEN_TRUST_CHECK_QUOTA_PROVIDER?.trim() ?? "upstash";
  if (provider === "upstash" && isPartnerFlowUpstashConfigured()) return { provider } as const;
  if (provider !== "postgres" || process.env.VERCEL_ENV !== "preview" ||
      !isTokenTrustPostgresPreviewGitRef(process.env.VERCEL_GIT_COMMIT_REF) ||
      tokenTrustCheckDailyLimit() !== 50) return null;

  const connectionString = process.env.TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL?.trim();
  if (!connectionString) return null;
  try {
    const url = new URL(connectionString);
    const user = decodeURIComponent(url.username);
    const direct = url.hostname === `db.${DEMO_SUPABASE_PROJECT_REF}.supabase.co` &&
      user === "token_trust_quota_login" && (!url.port || url.port === "5432");
    const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
      user === `token_trust_quota_login.${DEMO_SUPABASE_PROJECT_REF}` &&
      (url.port === "5432" || url.port === "6543");
    if (url.protocol === "postgresql:" && url.pathname === "/postgres" && url.password &&
        !url.search && !url.hash && (direct || pooler)) {
      return { provider, connectionString } as const;
    }
  } catch {
    // Invalid configuration leaves assessments disabled.
  }
  return null;
}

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
    && tokenTrustQuotaProvider() !== null;
}

function hasConfiguredSolanaRpc(): boolean {
  try {
    const rpc = new URL(process.env.TOKEN_TRUST_CHECK_SOLANA_RPC_URL?.trim() ?? "");
    return rpc.protocol === "https:" && !rpc.username && !rpc.password;
  } catch {
    return false;
  }
}
