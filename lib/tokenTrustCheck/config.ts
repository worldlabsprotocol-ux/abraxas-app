import "server-only";
import { X509Certificate } from "node:crypto";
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

/**
 * Preview-safe enablement diagnostics. Returns only booleans / non-secret metadata.
 * Never includes API keys, connection strings, certificates, or passwords.
 */
export function getTokenTrustCheckEnablementDiagnostics() {
  const plan = process.env.TOKEN_TRUST_CHECK_COINGECKO_API_PLAN?.trim().toLowerCase() ?? "";
  const gitRef = process.env.VERCEL_GIT_COMMIT_REF?.trim() || null;
  const dailyLimit = tokenTrustCheckDailyLimit();
  const rpc = diagnoseSolanaRpc();
  const db = diagnoseQuotaDatabaseUrl();
  const ca = diagnoseQuotaCaPem();
  const providerRaw = process.env.TOKEN_TRUST_CHECK_QUOTA_PROVIDER?.trim() || "upstash";
  const gates = {
    enabled_flag_is_1: process.env.TOKEN_TRUST_CHECK_ENABLED === "1",
    coingecko_api_key_present: Boolean(process.env.TOKEN_TRUST_CHECK_COINGECKO_API_KEY?.trim()),
    coingecko_plan_ok: plan === "demo" || plan === "pro",
    daily_limit_present: dailyLimit !== null,
    daily_limit_is_50: dailyLimit === 50,
    solana_rpc_ok: rpc.ok,
    vercel_env_is_preview: process.env.VERCEL_ENV === "preview",
    git_ref_allowlisted: isTokenTrustPostgresPreviewGitRef(gitRef ?? undefined),
    quota_provider_is_postgres: providerRaw === "postgres",
    quota_database_url_ok: db.ok,
    quota_ca_present: ca.present,
    quota_ca_ok: ca.ok,
    quota_provider_resolved: tokenTrustQuotaProvider() !== null,
  } as const;
  const failed_gates = (Object.entries(gates) as [keyof typeof gates, boolean][])
    .filter(([, ok]) => !ok)
    .map(([name]) => name);
  // CA PEM is not part of isTokenTrustCheckEnabled(); it is validated when quota connects.
  const failed_for_enablement = failed_gates.filter(
    (g) => g !== "quota_ca_present" && g !== "quota_ca_ok",
  );
  return {
    enabled: isTokenTrustCheckEnabled(),
    vercel_env: process.env.VERCEL_ENV?.trim() || null,
    git_commit_ref: gitRef,
    coingecko_plan: gates.coingecko_plan_ok ? plan : null,
    daily_limit: dailyLimit,
    quota_provider: providerRaw === "postgres" || providerRaw === "upstash" ? providerRaw : "other",
    solana_rpc: rpc,
    quota_database: db,
    quota_ca: ca,
    gates,
    failed_gates,
    failed_for_enablement,
  };
}

function hasConfiguredSolanaRpc(): boolean {
  return diagnoseSolanaRpc().ok;
}

function diagnoseSolanaRpc() {
  try {
    const rpc = new URL(process.env.TOKEN_TRUST_CHECK_SOLANA_RPC_URL?.trim() ?? "");
    const https = rpc.protocol === "https:";
    const no_userinfo = !rpc.username && !rpc.password;
    const host_present = Boolean(rpc.hostname);
    return { ok: https && no_userinfo && host_present, https, no_userinfo, host_present };
  } catch {
    return { ok: false, https: false, no_userinfo: false, host_present: false, parse_error: true as const };
  }
}

function diagnoseQuotaDatabaseUrl() {
  const raw = process.env.TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL?.trim() ?? "";
  if (!raw) {
    return {
      ok: false,
      present: false,
      protocol_postgresql: false,
      path_postgres: false,
      has_password: false,
      no_search_hash: false,
      demo_binding_ok: false,
      not_production_ref: true,
      host_kind: "missing" as const,
    };
  }
  try {
    const url = new URL(raw);
    const user = decodeURIComponent(url.username);
    const direct = url.hostname === `db.${DEMO_SUPABASE_PROJECT_REF}.supabase.co` &&
      user === "token_trust_quota_login" && (!url.port || url.port === "5432");
    const pooler = /^[a-z0-9-]+\.pooler\.supabase\.com$/.test(url.hostname) &&
      user === `token_trust_quota_login.${DEMO_SUPABASE_PROJECT_REF}` &&
      (url.port === "5432" || url.port === "6543");
    const protocol_postgresql = url.protocol === "postgresql:";
    const path_postgres = url.pathname === "/postgres";
    const has_password = Boolean(url.password);
    const no_search_hash = !url.search && !url.hash;
    const demo_binding_ok = Boolean(direct || pooler);
    const not_production_ref = !url.hostname.includes("bztwutzprwsdrtqdpymf") &&
      !user.includes("bztwutzprwsdrtqdpymf");
    const ok = protocol_postgresql && path_postgres && has_password && no_search_hash &&
      demo_binding_ok && not_production_ref;
    return {
      ok,
      present: true,
      protocol_postgresql,
      path_postgres,
      has_password,
      no_search_hash,
      demo_binding_ok,
      not_production_ref,
      host_kind: direct ? "direct_demo" as const : pooler ? "pooler_demo" as const : "other" as const,
    };
  } catch {
    return {
      ok: false,
      present: true,
      protocol_postgresql: false,
      path_postgres: false,
      has_password: false,
      no_search_hash: false,
      demo_binding_ok: false,
      not_production_ref: true,
      host_kind: "parse_error" as const,
    };
  }
}

function diagnoseQuotaCaPem() {
  const ca = process.env.TOKEN_TRUST_CHECK_QUOTA_CA_PEM?.trim() ?? "";
  if (!ca) return { present: false, ok: true, parses: false, is_ca: false };
  try {
    const cert = new X509Certificate(ca);
    const is_ca = Boolean(cert.ca);
    return { present: true, ok: is_ca, parses: true, is_ca };
  } catch {
    return { present: true, ok: false, parses: false, is_ca: false };
  }
}
