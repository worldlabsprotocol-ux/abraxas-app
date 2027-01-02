import { afterEach, expect, it, vi } from "vitest";
import { blocksHostedPreviewPersistence } from "./hostedPreviewPolicy";
import { getAbraxasPgPool } from "./pgPool";
import { getPersistenceAdmin, resetPersistenceClientForTests } from "./admin";
import { getSovereignStagingPgPool } from "./boundary/sovereignStagingPg.runtime";
import { getGovernanceOperatorPgPool } from "./boundary/governanceOperatorPg.runtime";
import { resolveTrustExecutionTransactionalPg } from "./trustExecutionTransactionalPg";
import { launchpadDurableExecutionStoreReady } from "@/lib/partner/launchpad/launchpadPersistence";

const preview = {
  VERCEL: "1",
  VERCEL_ENV: "preview",
  NODE_ENV: "production",
  ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
  ABRAXAS_PERSISTENCE_BACKEND: "postgres_direct",
  ABRAXAS_DATABASE_URL: "postgresql://preview-test:fixture@database.example/fixture",
  ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
  ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://preview-test:fixture@database.example/fixture",
  ABRAXAS_GOVERNANCE_OPERATOR_PG_URL: "postgresql://preview-test:fixture@database.example/fixture",
};

afterEach(() => {
  resetPersistenceClientForTests();
  vi.unstubAllEnvs();
});

it("refuses Preview PostgreSQL and reports execution unavailable even with writer credentials present", () => {
  expect(getAbraxasPgPool(preview)).toBeNull();
  expect(getSovereignStagingPgPool(preview)).toBeNull();
  expect(getGovernanceOperatorPgPool(preview)).toBeNull();
  expect(resolveTrustExecutionTransactionalPg(preview)).toBeNull();
  expect(launchpadDurableExecutionStoreReady(preview)).toBe(false);
});

it("refuses privileged PostgREST in Preview before opening a client", () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("ABRAXAS_PERSISTENCE_BACKEND", "supabase_postgrest");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://fixture.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  expect(getPersistenceAdmin()).toBeNull();
});

it("preserves the existing Production and disposable CI paths", () => {
  expect(blocksHostedPreviewPersistence({ VERCEL: "1", VERCEL_ENV: "production" })).toBe(false);
  expect(blocksHostedPreviewPersistence({ VERCEL_ENV: "preview", NODE_ENV: "test" })).toBe(false);
  expect(blocksHostedPreviewPersistence({ VERCEL: "1", NODE_ENV: "production" })).toBe(true);
  expect(blocksHostedPreviewPersistence({ VERCEL_ENV: "preview", NODE_ENV: "production" })).toBe(true);
});
