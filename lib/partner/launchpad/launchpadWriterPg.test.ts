// FILE: lib/partner/launchpad/launchpadWriterPg.test.ts

import { afterEach, describe, expect, it, vi } from "vitest";

const stagingPool = { id: "institutional-pool" };
const abraxasPool = { id: "abraxas-pool" };

const getSovereignStagingPgPool = vi.fn();
const getAbraxasPgPool = vi.fn();

vi.mock("@/lib/persistence/boundary/sovereignStagingPg.runtime", () => ({
  getSovereignStagingPgPool: (...args: unknown[]) => getSovereignStagingPgPool(...args),
}));

vi.mock("@/lib/persistence/pgPool", () => ({
  getAbraxasPgPool: (...args: unknown[]) => getAbraxasPgPool(...args),
}));

import {
  getLaunchpadWriterPgPool,
  resolveLaunchpadWriterPg,
} from "./launchpadWriterPg";

afterEach(() => {
  vi.clearAllMocks();
});

describe("launchpadWriterPg", () => {
  it("prefers the institutional transactional pool for Launchpad writes", () => {
    getSovereignStagingPgPool.mockReturnValue(stagingPool);
    getAbraxasPgPool.mockReturnValue(abraxasPool);

    const resolved = resolveLaunchpadWriterPg({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://abraxas@db.internal:5432/trust",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_production",
    });

    expect(resolved.source).toBe("institutional_transactional");
    expect(resolved.binding).toBe("institutional");
    expect(resolved.pool).toBe(stagingPool);
    expect(getLaunchpadWriterPgPool({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://abraxas@db.internal:5432/trust",
    })).toBe(stagingPool);
    expect(getAbraxasPgPool).not.toHaveBeenCalled();
  });

  it("falls back to Abraxas direct PostgreSQL when institutional pool is unavailable", () => {
    getSovereignStagingPgPool.mockReturnValue(null);
    getAbraxasPgPool.mockReturnValue(abraxasPool);

    const resolved = resolveLaunchpadWriterPg({
      ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
      ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
    });

    expect(resolved.source).toBe("abraxas_direct");
    expect(resolved.pool).toBe(abraxasPool);
  });

  it("reports unconfigured when neither Launchpad writer pool is bound", () => {
    getSovereignStagingPgPool.mockReturnValue(null);
    getAbraxasPgPool.mockReturnValue(null);

    const resolved = resolveLaunchpadWriterPg({
      ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    });

    expect(resolved).toEqual({
      pool: null,
      source: "unconfigured",
      binding: null,
    });
  });

});
