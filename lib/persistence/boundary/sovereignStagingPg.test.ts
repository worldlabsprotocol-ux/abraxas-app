import { describe, expect, it } from "vitest";
import { PRODUCTION_SUPABASE_PROJECT_REF } from "@/lib/passport/productionMigrationRelease";
import { SOVEREIGN_PRODUCTION_MAIN_DATABASE_ID } from "@/lib/sovereignRuntime/sovereignStagingConstants";
import {
  buildSovereignStagingPoolConfig,
  classifySovereignStagingProbeFailure,
  explainSovereignStagingPoolRefusal,
  getSovereignStagingPgPool,
  resetSovereignStagingPgPoolForTests,
  resolveSovereignStagingDatabaseUrl,
} from "./sovereignStagingPg";

const MAIN_PG_URL = `postgresql://abraxas@db.${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co:5432/postgres`;

describe("sovereign trust execution PostgreSQL binding", () => {
  it("accepts an explicit institutional binding", () => {
    expect(resolveSovereignStagingDatabaseUrl({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://abraxas:secret@postgres.internal:5432/abraxas",
    })).toContain("postgres.internal");
  });

  it("fails closed without an approved environment class or binding", () => {
    expect(resolveSovereignStagingDatabaseUrl({ NODE_ENV: "production", ABRAXAS_DATABASE_URL: "postgresql://ignored" })).toBeNull();
    expect(resolveSovereignStagingDatabaseUrl({ ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional" })).toBeNull();
  });

  it("never treats staging or disposable bindings as institutional authority", () => {
    expect(resolveSovereignStagingDatabaseUrl({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_STAGING_PG_URL: "postgresql://staging-only",
      ABRAXAS_SOVEREIGN_PG_URL: "postgresql://sovereign-test-only",
      ABRAXAS_DISPOSABLE_PG_TEST_URL: "postgresql://disposable-only",
    })).toBeNull();
  });

  it("keeps disposable execution on its explicit test-only binding", () => {
    expect(resolveSovereignStagingDatabaseUrl({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "disposable",
      ABRAXAS_DATABASE_URL: "postgresql://must-not-be-selected",
      ABRAXAS_DISPOSABLE_PG_TEST_URL: "postgresql://disposable-only",
    })).toBe("postgresql://disposable-only");
  });

  it("resolves passport hybrid transactional PostgreSQL when sovereign class is unset", () => {
    expect(resolveSovereignStagingDatabaseUrl({
      ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
      ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
    })).toContain("db.example.supabase.co");
  });

  it("does not reuse a pool after the approved binding changes", () => {
    const first = getSovereignStagingPgPool({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
      ABRAXAS_DATABASE_URL: "postgresql://127.0.0.1:5432/abraxas_one",
    });
    const second = getSovereignStagingPgPool({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
      ABRAXAS_DATABASE_URL: "postgresql://127.0.0.1:5432/abraxas_two",
    });

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    resetSovereignStagingPgPoolForTests();
  });

  it("refuses an institutional pool without identity or verified TLS", () => {
    const remote = "postgresql://abraxas@db.example:5432/abraxas_sandbox_trust";
    expect(explainSovereignStagingPoolRefusal(remote, {
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: remote,
    })?.code).toBe("missing_database_identity");
    expect(explainSovereignStagingPoolRefusal(remote, {
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
      ABRAXAS_DATABASE_URL: remote,
    })?.code).toBe("tls_required");
    expect(explainSovereignStagingPoolRefusal(remote, {
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
      ABRAXAS_DATABASE_URL: remote,
      ABRAXAS_PG_SSL: "require",
      ABRAXAS_PG_SSL_REJECT_UNAUTHORIZED: "0",
    })?.code).toBe("tls_verify_disabled");
    expect(getSovereignStagingPgPool({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sovereign_disposable",
      ABRAXAS_DATABASE_URL: remote,
      ABRAXAS_PG_SSL: "require",
    })).toBeNull();
    resetSovereignStagingPgPoolForTests();
  });

  it("verifies TLS for a non-local institutional connection and rejects known Supabase projects", () => {
    const remote = "postgresql://abraxas@db.example:5432/abraxas_sandbox_trust";
    const config = buildSovereignStagingPoolConfig(remote, { ABRAXAS_PG_SSL: "require" });
    expect(config.ssl).toEqual({ rejectUnauthorized: true });
    expect(explainSovereignStagingPoolRefusal(
      "postgresql://abraxas@db.ocntwbxarpjeixdnzide.supabase.co:5432/postgres",
      {
        ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
        ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
        ABRAXAS_DATABASE_URL: "postgresql://abraxas@db.ocntwbxarpjeixdnzide.supabase.co:5432/postgres",
        ABRAXAS_PG_SSL: "require",
      },
    )?.code).toBe("shared_demo_database_denied");
    expect(explainSovereignStagingPoolRefusal(MAIN_PG_URL, {
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
      ABRAXAS_DATABASE_URL: MAIN_PG_URL,
      ABRAXAS_PG_SSL: "require",
    })?.code).toBe("production_supabase_ref_forbidden");
  });

  it("permits MAIN when institutional transactional bind is explicitly authorized", () => {
    const env = {
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: SOVEREIGN_PRODUCTION_MAIN_DATABASE_ID,
      ABRAXAS_DATABASE_URL: MAIN_PG_URL,
      ABRAXAS_SOVEREIGN_PRODUCTION_TRANSACTIONAL_BIND_AUTHORIZATION: "operator-main-bind-test",
      ABRAXAS_SOVEREIGN_PRODUCTION_TRANSACTIONAL_BIND_AUTHORIZATION_EXPECTED: "operator-main-bind-test",
      ABRAXAS_PG_SSL: "require",
      ABRAXAS_PG_SSL_REJECT_UNAUTHORIZED: "1",
    };
    expect(explainSovereignStagingPoolRefusal(MAIN_PG_URL, env)).toBeNull();
  });

  it("classifies policy refusal separately from connection failure for probes", () => {
    const refusal = explainSovereignStagingPoolRefusal(MAIN_PG_URL, {
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
      ABRAXAS_DATABASE_URL: MAIN_PG_URL,
    });
    expect(refusal?.code).toBe("production_supabase_ref_forbidden");
    expect(
      classifySovereignStagingProbeFailure({
        databaseUrl: MAIN_PG_URL,
        env: {},
        policyRefusal: refusal,
      }),
    ).toBe("policy_refusal");
    expect(
      classifySovereignStagingProbeFailure({
        databaseUrl: MAIN_PG_URL,
        env: {},
        policyRefusal: null,
        connectionError: "ECONNREFUSED",
      }),
    ).toBe("connection_failure");
  });
});
