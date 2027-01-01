import { describe, expect, it, vi } from "vitest";
import { assessTrustExecutionStoreReadiness } from "./trustExecutionStoreReadiness";

const pool = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/persistence/boundary/sovereignStagingPg.runtime", () => ({ getSovereignStagingPgPool: () => pool }));

describe("assessTrustExecutionStoreReadiness", () => {
  it("does not expose database host or project ref in public readiness shape", async () => {
    pool.query.mockRejectedValueOnce(new Error("Connection refused for private-db.example"));
    const readiness = await assessTrustExecutionStoreReadiness({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://postgres:secret@db.internal.example:5432/postgres",
      ABRAXAS_SOVEREIGN_DATABASE_ID: "abraxas_sandbox_trust",
    });
    expect(JSON.stringify(readiness)).not.toContain("db.internal.example");
    expect(JSON.stringify(readiness)).not.toContain("secret");
    expect(pool.query).toHaveBeenCalledOnce();
    expect(JSON.stringify(readiness)).not.toContain("private-db.example");
    expect(readiness.postgres_ping).toBe(false);
    expect(readiness).not.toHaveProperty("transactional_host_sanitized");
    expect(readiness).not.toHaveProperty("transactional_supabase_project_ref");
  });

  it("fails sandbox receipt readiness when store is not configured", async () => {
    const readiness = await assessTrustExecutionStoreReadiness({});
    expect(readiness.sandbox_receipt_persistence_ready).toBe(false);
    expect(readiness.configured).toBe(false);
  });
});