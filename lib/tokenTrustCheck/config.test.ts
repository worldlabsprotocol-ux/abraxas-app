import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function loadConfig() {
  return import("./config");
}

describe("tokenTrustQuotaProvider postgres Preview isolation", () => {
  function stubPostgresPreview(ref: string, env = "preview") {
    vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_PROVIDER", "postgres");
    vi.stubEnv("TOKEN_TRUST_CHECK_DAILY_LIMIT", "50");
    vi.stubEnv("VERCEL_ENV", env);
    vi.stubEnv("VERCEL_GIT_COMMIT_REF", ref);
    vi.stubEnv(
      "TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL",
      "postgresql://token_trust_quota_login:fixture@db.ocntwbxarpjeixdnzide.supabase.co:5432/postgres",
    );
  }

  it("allows the legacy Preview branch and the Consumer hackathon branch", async () => {
    for (const ref of ["codex/token-trust-check-preview", "hackathon/coingecko-consumer-ttc"]) {
      vi.resetModules();
      stubPostgresPreview(ref);
      const { tokenTrustQuotaProvider } = await loadConfig();
      expect(tokenTrustQuotaProvider()?.provider).toBe("postgres");
    }
  });

  it("rejects Seeker, main, and Production environment", async () => {
    stubPostgresPreview("hackathon/seeker-mobile");
    expect((await loadConfig()).tokenTrustQuotaProvider()).toBeNull();

    vi.resetModules();
    stubPostgresPreview("main");
    expect((await loadConfig()).tokenTrustQuotaProvider()).toBeNull();

    vi.resetModules();
    stubPostgresPreview("hackathon/coingecko-consumer-ttc", "production");
    expect((await loadConfig()).tokenTrustQuotaProvider()).toBeNull();

    vi.resetModules();
    stubPostgresPreview("hackathon/coingecko-consumer-ttc", "development");
    expect((await loadConfig()).tokenTrustQuotaProvider()).toBeNull();
  });

  it("rejects Production Supabase project bindings", async () => {
    stubPostgresPreview("hackathon/coingecko-consumer-ttc");
    vi.stubEnv(
      "TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL",
      "postgresql://token_trust_quota_login:fixture@db.bztwutzprwsdrtqdpymf.supabase.co:5432/postgres",
    );
    expect((await loadConfig()).tokenTrustQuotaProvider()).toBeNull();
  });
});

describe("getTokenTrustCheckEnablementDiagnostics", () => {
  it("reports failed gates without exposing secret values", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF", "hackathon/coingecko-consumer-ttc");
    vi.stubEnv("TOKEN_TRUST_CHECK_ENABLED", "1");
    vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_KEY", "test-key");
    vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_PLAN", "pro");
    vi.stubEnv("TOKEN_TRUST_CHECK_DAILY_LIMIT", "50");
    vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_PROVIDER", "postgres");
    vi.stubEnv("TOKEN_TRUST_CHECK_SOLANA_RPC_URL", "https://example-rpc.invalid");
    vi.stubEnv(
      "TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL",
      "postgresql://token_trust_quota_login:fixture@db.ocntwbxarpjeixdnzide.supabase.co:5432/postgres",
    );
    const { getTokenTrustCheckEnablementDiagnostics } = await loadConfig();
    const d = getTokenTrustCheckEnablementDiagnostics();
    expect(d.enabled).toBe(true);
    expect(d.failed_for_enablement).toEqual([]);
    expect(d.git_commit_ref).toBe("hackathon/coingecko-consumer-ttc");
    expect(JSON.stringify(d)).not.toMatch(/fixture|test-key|postgresql:\/\//);
  });

  it("names the enabled_flag gate when TOKEN_TRUST_CHECK_ENABLED is missing", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_GIT_COMMIT_REF", "hackathon/coingecko-consumer-ttc");
    vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_KEY", "test-key");
    vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_PLAN", "pro");
    vi.stubEnv("TOKEN_TRUST_CHECK_DAILY_LIMIT", "50");
    vi.stubEnv("TOKEN_TRUST_CHECK_QUOTA_PROVIDER", "postgres");
    vi.stubEnv("TOKEN_TRUST_CHECK_SOLANA_RPC_URL", "https://example-rpc.invalid");
    vi.stubEnv(
      "TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL",
      "postgresql://token_trust_quota_login:fixture@db.ocntwbxarpjeixdnzide.supabase.co:5432/postgres",
    );
    const { getTokenTrustCheckEnablementDiagnostics } = await loadConfig();
    const d = getTokenTrustCheckEnablementDiagnostics();
    expect(d.enabled).toBe(false);
    expect(d.failed_for_enablement).toContain("enabled_flag_is_1");
  });
});
