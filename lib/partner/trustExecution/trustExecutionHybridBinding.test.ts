// FILE: lib/partner/trustExecution/trustExecutionHybridBinding.test.ts

import { describe, expect, it } from "vitest";
import { assessTrustExecutionHybridBinding } from "./trustExecutionHybridBinding";

describe("assessTrustExecutionHybridBinding", () => {
  it("passes through when transactional binding is institutional", () => {
    const status = assessTrustExecutionHybridBinding({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://abraxas@db.internal:5432/trust",
    });
    expect(status.accepted).toBe(!0);
    if (status.accepted) expect(status.mode).toBe("not_hybrid");
  });

  it("fails closed when hybrid refs mismatch", () => {
    const status = assessTrustExecutionHybridBinding({
      ABRAXAS_PERSISTENCE_BACKEND: "supabase_postgrest",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      ABRAXAS_PASSPORT_TRANSACTION_PG: "1",
      ABRAXAS_PASSPORT_DATABASE_URL: "postgresql://postgres:pw@db.example.supabase.co:5432/postgres",
      ABRAXAS_PASSPORT_SUPABASE_PROJECT_REF: "wrong-ref",
    });
    expect(status.accepted).toBe(!1);
  });
});