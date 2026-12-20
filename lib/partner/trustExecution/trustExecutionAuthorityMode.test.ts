// FILE: lib/partner/trustExecution/trustExecutionAuthorityMode.test.ts

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/partner/launchpad/launchpadPersistence", () => ({
  launchpadUsesSovereignPostgres: () => false,
}));

const poolRef = { available: false };
vi.mock("@/lib/persistence/boundary/sovereignStagingPg.runtime", () => ({
  getSovereignStagingPgPool: () => (poolRef.available ? { query: vi.fn() } : null),
}));

import {
  launchpadIsAuthoritativeApplicationScope,
  resolveTrustExecutionAuthorityMode,
} from "./trustExecutionAuthorityMode";

describe("resolveTrustExecutionAuthorityMode", () => {
  it("uses sovereign PG when disposable proof has no PostgREST", () => {
    poolRef.available = !0;
    const mode = resolveTrustExecutionAuthorityMode({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "disposable",
      ABRAXAS_DISPOSABLE_PG_TEST_URL: "postgresql://127.0.0.1:5432/test",
    });
    expect(mode).toBe("sovereign_launchpad_unified");
    expect(launchpadIsAuthoritativeApplicationScope(mode)).toBe(false);
    poolRef.available = !1;
  });

  it("uses split launchpad when institutional has PostgREST and sovereign pool", () => {
    poolRef.available = !0;
    const mode = resolveTrustExecutionAuthorityMode({
      ABRAXAS_SOVEREIGN_ENV_CLASS: "institutional",
      ABRAXAS_DATABASE_URL: "postgresql://127.0.0.1:5432/sovereign",
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    });
    expect(mode).toBe("split_launchpad_authoritative");
    poolRef.available = !1;
  });
});