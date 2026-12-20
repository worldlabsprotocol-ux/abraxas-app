// FILE: lib/persistence/trustExecutionTransactionalPg.test.ts

import { describe, expect, it } from "vitest";
import {
  resolveTrustExecutionTransactionalPg,
  trustExecutionTransactionalPgConfigured,
} from "./trustExecutionTransactionalPg";

describe("trustExecutionTransactionalPg", () => {
  it("prefers institutional sovereign URL when env class is institutional", () => {
    const resolution = resolveTrustExecutionTransactionalPg({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://abraxas@db.internal:5432/trust",
    });
    expect(resolution?.binding).toBe("institutional");
    expect(resolution?.databaseUrl).toContain("db.internal");
  });

  it("uses validated passport hybrid when postgrest is default and sovereign class unset", () => {
    const env = {
      ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
      ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
    };
    expect(trustExecutionTransactionalPgConfigured(env)).toBe(!0);
    const resolution = resolveTrustExecutionTransactionalPg(env);
    expect(resolution?.binding).toBe("passport_hybrid");
  });

  it("fails closed without institutional or hybrid binding", () => {
    expect(
      trustExecutionTransactionalPgConfigured({
        ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
        NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      }),
    ).toBe(false);
  });
});