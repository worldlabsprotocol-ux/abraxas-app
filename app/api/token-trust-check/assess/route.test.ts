import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/token-trust-check/assess/route";
import { inspectSolanaMint } from "@/lib/tokenTrustCheck/solanaMint";
import { checkUpstashRateLimitWithPrefix } from "@/lib/partner/partnerFlowUpstashStore";

const { reservePostgres } = vi.hoisted(() => ({ reservePostgres: vi.fn() }));
vi.mock("@/lib/tokenTrustCheck/postgresQuota", () => ({ reservePostgresTokenAssessment: reservePostgres }));
vi.mock("@/lib/tokenTrustCheck/solanaMint", () => ({ inspectSolanaMint: vi.fn().mockResolvedValue({}) }));
vi.mock("@/lib/partner/partnerFlowUpstashStore", () => ({
  isPartnerFlowUpstashConfigured: () => true,
  checkUpstashRateLimitWithPrefix: vi.fn(),
}));
beforeEach(() => {
  vi.stubEnv("TOKEN_TRUST_CHECK_ENABLED", "1");
  vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_KEY", "test-fixture");
  vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_PLAN", "pro");
  vi.stubEnv("TOKEN_TRUST_CHECK_DAILY_LIMIT", "80");
  vi.stubEnv("TOKEN_TRUST_CHECK_SOLANA_RPC_URL", "https://api.mainnet-beta.solana.com");
  vi.mocked(inspectSolanaMint).mockClear();
  vi.mocked(checkUpstashRateLimitWithPrefix).mockReset().mockResolvedValue({
    allowed: true, attemptsInWindow: 1, retryAfterSec: 60,
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("makes no upstream request when the feature is disabled", async () => {
  vi.stubEnv("TOKEN_TRUST_CHECK_ENABLED", "0");
  const upstream = vi.fn();
  vi.stubGlobal("fetch", upstream);
  const result = await POST(new NextRequest("http://localhost/api/token-trust-check/assess", { method: "POST" }));
  expect(result.status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
});

it("reports upstream CoinGecko 400 as a retryable 502 without relaying provider text", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    status: { error_code: 10010, error_message: "Provider message containing private configuration" },
  }, { status: 400 })));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const response = await POST(new NextRequest("http://localhost/api/token-trust-check/assess", {
    method: "POST",
    body: JSON.stringify({ mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }),
  }));
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({
    error: "CoinGecko market data is temporarily unavailable. Retry in a moment.",
    decision: "unavailable",
  });
  expect(warn).toHaveBeenCalledWith("[CoinGecko] Contract lookup failed", expect.objectContaining({
    status: 400, providerCode: 10010, category: "plan_mismatch", responseType: "json",
  }));
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private configuration");
});

const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const submit = (value = mint) => POST(new NextRequest("http://localhost/api/token-trust-check/assess", {
  method: "POST", body: JSON.stringify({ mint: value }),
}));

it("rejects invalid or oversized input before charging upstream quota", async () => {
  expect((await submit("invalid")).status).toBe(400);
  expect((await submit("x".repeat(1100))).status).toBe(413);
  expect(checkUpstashRateLimitWithPrefix).not.toHaveBeenCalled();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
});

it("denies shared quota exhaustion before Solana or CoinGecko egress", async () => {
  vi.mocked(checkUpstashRateLimitWithPrefix).mockResolvedValueOnce({ allowed: false, attemptsInWindow: 10, retryAfterSec: 15 });
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const response = await submit();
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("15");
  expect(inspectSolanaMint).not.toHaveBeenCalled();
  expect(fetcher).not.toHaveBeenCalled();
});

it("fails closed when quota protection is unavailable", async () => {
  vi.mocked(checkUpstashRateLimitWithPrefix).mockRejectedValueOnce(new Error("quota service unavailable"));
  expect((await submit()).status).toBe(503);
  expect(inspectSolanaMint).not.toHaveBeenCalled();
});

it("applies both distributed limits before returning an unsupported asset", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
  expect((await submit()).status).toBe(404);
  expect(checkUpstashRateLimitWithPrefix).toHaveBeenNthCalledWith(1, expect.objectContaining({ limit: 10, windowSec: 60, failClosedOnTimeout: true }));
  expect(checkUpstashRateLimitWithPrefix).toHaveBeenNthCalledWith(2, expect.objectContaining({ limit: 80, windowSec: 86400, failClosedOnTimeout: true }));
});

it("reports finalized Solana failure without calling CoinGecko", async () => {
  vi.mocked(inspectSolanaMint).mockRejectedValueOnce(new Error("private RPC details"));
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const response = await submit();
  expect(response.status).toBe(422);
  expect(JSON.stringify(await response.json())).not.toContain("private RPC details");
  expect(fetcher).not.toHaveBeenCalled();
});

it("exports a v2 assessment bound to the requested mint, provider data and policy outcome", async () => {
  const observedAt = "2026-12-03T12:00:00.000Z";
  vi.mocked(inspectSolanaMint).mockResolvedValueOnce({
    address: mint, source: "solana_rpc", network: "mainnet", commitment: "finalized", slot: 100,
    genesis_hash: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d", observed_at: observedAt,
    program: "SPL Token", owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    decimals: 6, supply_base_units: "1000000", mint_authority: null, freeze_authority: null, extensions: [],
    holder_concentration: {
      source: "solana_rpc", accounts_observed: 2, largest_account_share: 0.4, top10_share_of_supply: 0.7,
    },
  });
  const providerUpdatedAt = new Date(Date.now() - 5 * 60_000).toISOString();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    id: "usd-coin", name: "USDC", symbol: "usdc", platforms: { solana: mint },
    market_data: {
      last_updated: providerUpdatedAt,
      current_price: { usd: 1 }, market_cap: { usd: 100 }, total_volume: { usd: 50 },
      price_change_percentage_24h: 0.1,
    },
  })));
  const response = await submit();
  expect(response.status).toBe(200);
  const payload = await response.json();
  expect(payload.portable_evidence).toMatchObject({
    schema_version: "2.0.0",
    evidence_commitment: { schema: "token_trust_assessment_v2", digest: payload.evidence.digest },
    evidence_manifest: [{
      coingecko_contract_address: mint, price_retrieved_at: providerUpdatedAt,
      token_mint: mint, coingecko_id: "usd-coin", data_freshness_minutes: 5,
      onchain: { address: mint, commitment: "finalized", slot: 100, observed_at: observedAt },
      assessment: { ...payload.assessment, decision: "sufficient_evidence", policy_version: "token-trust-policy-v1" },
    }],
  });
  expect(payload.verification_options.receipt_issuance_status).toBe("blocked");
});

function configurePostgresQuota() {
  vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_PROVIDER", "postgres");
  vi.stubEnv("TOKEN_TRUST_CHECK_DAILY_LIMIT", "50");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "codex/token-trust-check-preview");
  vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL",
    "postgresql://token_trust_quota_login:fixture@db.ocntwbxarpjeixdnzide.supabase.co:5432/postgres");
}

it("denies quota with the database retry time and no provider calls", async () => {
  configurePostgresQuota();
  reservePostgres.mockResolvedValueOnce({ allowed: false, retryAfterSec: 90 });
  vi.stubGlobal("fetch", vi.fn());
  const response = await submit();
  expect(response.status).toBe(429);
  expect(response.headers.get("retry-after")).toBe("90");
  expect(checkUpstashRateLimitWithPrefix).not.toHaveBeenCalled();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("fails closed on a PostgreSQL reservation timeout", async () => {
  configurePostgresQuota();
  reservePostgres.mockRejectedValueOnce(new Error("quota timeout"));
  expect((await submit()).status).toBe(503);
  expect(checkUpstashRateLimitWithPrefix).not.toHaveBeenCalled();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
});

it("refuses the PostgreSQL provider outside the isolated branch", async () => {
  configurePostgresQuota();
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "main");
  reservePostgres.mockClear();
  expect((await submit()).status).toBe(503);
  expect(reservePostgres).not.toHaveBeenCalled();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
});

it("accepts the Consumer hackathon Preview git ref for PostgreSQL quota gating", async () => {
  configurePostgresQuota();
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "hackathon/coingecko-consumer-ttc");
  reservePostgres.mockResolvedValueOnce({ allowed: false, retryAfterSec: 30 });
  vi.stubGlobal("fetch", vi.fn());
  const response = await submit();
  expect(response.status).toBe(429);
  expect(reservePostgres).toHaveBeenCalledOnce();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it("refuses PostgreSQL quota on Seeker or other non-allow-listed Preview refs", async () => {
  configurePostgresQuota();
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "hackathon/seeker-mobile");
  reservePostgres.mockClear();
  expect((await submit()).status).toBe(503);
  expect(reservePostgres).not.toHaveBeenCalled();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
});

it("refuses PostgreSQL quota when VERCEL_ENV is production even on an allow-listed ref", async () => {
  configurePostgresQuota();
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_GIT_COMMIT_REF", "hackathon/coingecko-consumer-ttc");
  reservePostgres.mockClear();
  expect((await submit()).status).toBe(503);
  expect(reservePostgres).not.toHaveBeenCalled();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
});

it("refuses a PostgreSQL binding to the known Production project", async () => {
  configurePostgresQuota();
  vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL",
    "postgresql://token_trust_quota_login:fixture@db.bztwutzprwsdrtqdpymf.supabase.co:5432/postgres");
  reservePostgres.mockClear();
  expect((await submit()).status).toBe(503);
  expect(reservePostgres).not.toHaveBeenCalled();
  expect(inspectSolanaMint).not.toHaveBeenCalled();
});
