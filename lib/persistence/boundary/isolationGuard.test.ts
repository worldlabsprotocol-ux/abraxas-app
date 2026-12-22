import { describe, expect, it } from "vitest";
import { PRODUCTION_SUPABASE_PROJECT_REF } from "@/lib/passport/productionMigrationRelease";
import { SOVEREIGN_PRODUCTION_MAIN_DATABASE_ID } from "@/lib/sovereignRuntime/sovereignStagingConstants";
import {
  assertNotProductionSupabaseProject,
  evaluateShadowPersistenceIsolation,
  isAuthorizedProductionMainSupabaseTransactionalBind,
} from "./isolationGuard";
import { SHADOW_PERSISTENCE_COMPARE_ENV, SOVEREIGN_STAGING_PG_URL_ENV } from "./config";

const MAIN_URL = `postgresql://postgres:pw@db.${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co:5432/postgres`;

function authorizedMainBindEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
    ABRAXAS_SOVEREIGN_DATABASE_ID: SOVEREIGN_PRODUCTION_MAIN_DATABASE_ID,
    ABRAXAS_DATABASE_URL: MAIN_URL,
    ABRAXAS_SOVEREIGN_PRODUCTION_TRANSACTIONAL_BIND_AUTHORIZATION: "operator-main-bind-test",
    ABRAXAS_SOVEREIGN_PRODUCTION_TRANSACTIONAL_BIND_AUTHORIZATION_EXPECTED: "operator-main-bind-test",
    ...overrides,
  };
}

describe("production MAIN transactional bind", () => {
  it("confirms current refusal code for MAIN without explicit bind", () => {
    const issue = assertNotProductionSupabaseProject(MAIN_URL);
    expect(issue?.code).toBe("production_supabase_ref_forbidden");
  });

  it("allows MAIN only with institutional class, database id, URL parity, and paired authorization", () => {
    const env = authorizedMainBindEnv();
    if (!isAuthorizedProductionMainSupabaseTransactionalBind(env, MAIN_URL)) {
      throw new Error("expected MAIN bind to be authorized");
    }
    expect(assertNotProductionSupabaseProject(MAIN_URL, env)).toBeNull();
  });

  it("rejects MAIN bind when authorization tokens mismatch", () => {
    const env = authorizedMainBindEnv({
      ABRAXAS_SOVEREIGN_PRODUCTION_TRANSACTIONAL_BIND_AUTHORIZATION_EXPECTED: "other",
    });
    expect(assertNotProductionSupabaseProject(MAIN_URL, env)?.code).toBe(
      "production_supabase_ref_forbidden",
    );
  });

  it("rejects MAIN bind outside institutional env class", () => {
    const env = authorizedMainBindEnv({ ABRAXAS_SOVEREIGN_ENV_CLASS: "staging" });
    expect(assertNotProductionSupabaseProject(MAIN_URL, env)?.code).toBe(
      "production_supabase_ref_forbidden",
    );
  });

  it("keeps shadow compare blocked against MAIN even when bind env is present", () => {
    const isolation = evaluateShadowPersistenceIsolation({
      ...authorizedMainBindEnv(),
      [SHADOW_PERSISTENCE_COMPARE_ENV]: "compare",
      [SOVEREIGN_STAGING_PG_URL_ENV]: MAIN_URL,
    });
    expect(isolation.ok).toBe(false);
    if (isolation.ok) return;
    expect(
      isolation.issues.filter((i) => i.code === "production_supabase_ref_forbidden"),
    ).toHaveLength(1);
  });
});