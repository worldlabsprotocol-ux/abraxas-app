// FILE: lib/partner/launchpad/launchpadPersistence.test.ts

import { describe, expect, it } from "vitest";
import {
  launchpadDurableExecutionStoreReady,
  launchpadUsesSovereignPostgres,
} from "./launchpadPersistence";

describe("launchpadPersistence", () => {
  it("enables harness receipts on passport hybrid without sovereign native account", () => {
    expect(
      launchpadUsesSovereignPostgres({
        ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
        ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
      }),
    ).toBe(false);
    expect(
      launchpadDurableExecutionStoreReady({
        ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
        ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
        ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
      }),
    ).toBe(!0);
  });

  it("enables harness path when institutional trust-execution PG is bound", () => {
    expect(
      launchpadDurableExecutionStoreReady({
        ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
        ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
        ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_production",
        ABRAXAS_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
      }),
    ).toBe(!0);
  });

  it("does not flip global Abraxas direct PG enablement for institutional Launchpad binding", async () => {
    const { isAbraxasDirectPostgresEnabled } = await import("@/lib/persistence/pgPool");
    expect(
      isAbraxasDirectPostgresEnabled({
        ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
        ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
        ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_production",
        ABRAXAS_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
      }),
    ).toBe(false);
  });
});
