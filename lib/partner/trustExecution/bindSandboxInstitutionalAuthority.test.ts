// FILE: lib/partner/trustExecution/bindSandboxInstitutionalAuthority.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest";

const getLaunchpadApplicationForPartner = vi.fn();
const syncInstitutionalAuthority = vi.fn();
const MIRROR_ENABLED = Boolean(1);

vi.mock("@/lib/partner/launchpad/resolveLaunchpadApplication.server", () => ({
  getLaunchpadApplicationForPartner: (...args: unknown[]) => getLaunchpadApplicationForPartner(...args),
}));

vi.mock("./syncInstitutionalAuthority.server", () => ({
  syncInstitutionalAuthority: (...args: unknown[]) => syncInstitutionalAuthority(...args),
}));

vi.mock("./trustExecutionAuthorityMode", () => ({
  optionalInstitutionalMirrorEnabled: () => MIRROR_ENABLED,
  resolveTrustExecutionAuthorityMode: () => "split_launchpad_authoritative",
}));

import { bindSandboxInstitutionalAuthorityAfterProvision } from "./bindSandboxInstitutionalAuthority";

describe("bindSandboxInstitutionalAuthorityAfterProvision", () => {
  beforeEach(() => {
    getLaunchpadApplicationForPartner.mockReset();
    syncInstitutionalAuthority.mockReset();
  });

  it("binds using Launchpad source for the authorized partner scope", async () => {
    const app = {
      id: "00000000-0000-4000-8000-000000000101",
      partner_id: "studio-partner",
      policy_id: "policy-studio-v1",
      policy_version: 1,
      status: "active",
      updated_at: "2026-12-19T00:00:00.000Z",
      environment: "sandbox",
    };
    getLaunchpadApplicationForPartner.mockResolvedValue(app);
    syncInstitutionalAuthority.mockResolvedValue({ ok: Boolean(1) });

    const result = await bindSandboxInstitutionalAuthorityAfterProvision({
      applicationId: app.id,
      partnerId: app.partner_id,
      logContext: "test",
    });

    expect(result.ok).toBe(Boolean(1));
    expect(getLaunchpadApplicationForPartner).toHaveBeenCalledWith(app.id, app.partner_id);
    expect(syncInstitutionalAuthority).toHaveBeenCalledWith({
      authorizedApplicationId: app.id,
      source: expect.objectContaining({
        applicationId: app.id,
        partnerId: app.partner_id,
        policyId: app.policy_id,
      }),
      launchpadApplication: app,
    });
  });

  it("does not fail provision when optional mirror rejects binding", async () => {
    getLaunchpadApplicationForPartner.mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000102",
      partner_id: "p1",
      policy_id: "policy",
      policy_version: 1,
      status: "active",
      updated_at: "2026-12-19T00:00:00.000Z",
      environment: "sandbox",
    });
    syncInstitutionalAuthority.mockResolvedValue({ ok: false, code: "institutional_authority_store_unavailable" });

    const result = await bindSandboxInstitutionalAuthorityAfterProvision({
      applicationId: "00000000-0000-4000-8000-000000000102",
      partnerId: "p1",
      logContext: "test",
    });

    expect(result.ok).toBe(Boolean(1));
  });
});