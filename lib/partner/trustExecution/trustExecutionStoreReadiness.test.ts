import { describe, expect, it } from "vitest";
import { assessTrustExecutionStoreReadiness } from "./trustExecutionStoreReadiness";

describe("assessTrustExecutionStoreReadiness", () => {
  it("reports unconfigured store without leaking credentials", async () => {
    const readiness = await assessTrustExecutionStoreReadiness({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
    });
    expect(readiness.configured).toBe(false);
    expect(readiness.transactional_host_sanitized).toBeNull();
    expect(readiness.detail.join(" ")).not.toMatch(/postgresql:\/\//);
  });

  it("surfaces sanitized host from transactional URL shape only", async () => {
    const readiness = await assessTrustExecutionStoreReadiness({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://postgres:secret@db.example.internal:5432/postgres",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
      ABRAXAS_PASSPORT_HYBRID_PRODUCTION_AUTHORIZED: "1",
      ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
      ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://postgres:secret@db.example.internal:5432/postgres",
      NEXT_PUBLIC_SUPABASE_URL: "https://bztwutzprwsdrtqdpymf.supabase.co",
    });
    expect(readiness.transactional_host_sanitized).toBe("db.example.internal");
    expect(readiness.transactional_supabase_project_ref).toBeNull();
    expect(JSON.stringify(readiness)).not.toContain("secret");
  });
});