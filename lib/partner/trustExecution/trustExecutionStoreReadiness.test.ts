import { describe, expect, it } from "vitest";
import { assessTrustExecutionStoreReadiness } from "./trustExecutionStoreReadiness";

describe("assessTrustExecutionStoreReadiness", () => {
  it("does not expose database host or project ref in public readiness shape", async () => {
    const readiness = await assessTrustExecutionStoreReadiness({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://postgres:secret@db.internal.example:5432/postgres",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
    });
    expect(JSON.stringify(readiness)).not.toContain("db.internal.example");
    expect(JSON.stringify(readiness)).not.toContain("secret");
    expect(readiness).not.toHaveProperty("transactional_host_sanitized");
    expect(readiness).not.toHaveProperty("transactional_supabase_project_ref");
  });

  it("fails sandbox receipt readiness when store is not configured", async () => {
    const readiness = await assessTrustExecutionStoreReadiness({});
    expect(readiness.sandbox_receipt_persistence_ready).toBe(false);
    expect(readiness.configured).toBe(false);
  });
});