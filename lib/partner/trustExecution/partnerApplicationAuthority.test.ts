// FILE: lib/partner/trustExecution/partnerApplicationAuthority.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest";

const getLaunchpadApplicationForPartner = vi.fn();
const querySovereignStagingPg = vi.fn();

vi.mock("@/lib/partner/launchpad/resolveLaunchpadApplication.server", () => ({
  getLaunchpadApplicationForPartner: (...args: unknown[]) => getLaunchpadApplicationForPartner(...args),
}));

vi.mock("@/lib/partner/launchpad/launchpadPersistence", () => ({
  launchpadUsesSovereignPostgres: vi.fn(() => false),
}));

const getSovereignStagingPgPool = vi.fn(() => ({ query: vi.fn() }));

vi.mock("@/lib/persistence/boundary/sovereignStagingPg.runtime", () => ({
  getSovereignStagingPgPool: (...args: unknown[]) => getSovereignStagingPgPool(...args),
  querySovereignStagingPg: (...args: unknown[]) => querySovereignStagingPg(...args),
}));

import { loadPartnerApplicationAuthority, partnerScopeFromLaunchpadApplication } from "./partnerApplicationAuthority";

describe("partnerApplicationAuthority", () => {
  beforeEach(() => {
    getLaunchpadApplicationForPartner.mockReset();
    querySovereignStagingPg.mockReset();
    getSovereignStagingPgPool.mockReturnValue({ query: vi.fn() });
  });

  it("maps Launchpad application rows to authoritative scope", () => {
    const scope = partnerScopeFromLaunchpadApplication({
      id: "00000000-0000-4000-8000-000000000201",
      partner_id: "partner-a",
      policy_id: "policy-a-v1",
      policy_version: 1,
      status: "active",
      updated_at: "2026-12-20T12:00:00.000Z",
      environment: "sandbox",
      public_slug: "slug",
      application_name: "App",
      display_name: "App",
      policy_template_id: "age_21_retail",
      allowed_return_urls: [],
      api_key_id: null,
      production_api_key_id: null,
      production_key_revealed_at: null,
      idempotency_key: null,
      created_at: "2026-12-20T12:00:00.000Z",
    });
    expect(scope?.sourceRevision).toBe("2026-12-20T12:00:00.000Z");
    expect(scope?.policyId).toBe("policy-a-v1");
  });

  it("loads scope from Launchpad when PostgREST is authoritative", async () => {
    getSovereignStagingPgPool.mockReturnValue(null);
    getLaunchpadApplicationForPartner.mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000202",
      partner_id: "partner-b",
      policy_id: "policy-b-v1",
      policy_version: 2,
      status: "active",
      updated_at: "2026-12-19T08:00:00.000Z",
      environment: "sandbox",
    });
    const scope = await loadPartnerApplicationAuthority({
      partnerId: "partner-b",
      applicationId: "00000000-0000-4000-8000-000000000202",
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "https://ci-placeholder.supabase.co",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ci-placeholder",
      },
    });
    expect(scope?.policyVersion).toBe(2);
    expect(querySovereignStagingPg).not.toHaveBeenCalled();
  });
});