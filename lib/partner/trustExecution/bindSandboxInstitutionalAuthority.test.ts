// FILE: lib/partner/trustExecution/bindSandboxInstitutionalAuthority.test.ts

import { beforeEach, describe, expect, it, vi } from "vitest";

const getLaunchpadApplicationForPartner = vi.fn();
const syncInstitutionalAuthority = vi.fn();

vi.mock("@/lib/partner/launchpad/resolveLaunchpadApplication.server", () => ({
  getLaunchpadApplicationForPartner: (...args: unknown[]) => getLaunchpadApplicationForPartner(...args),
}));

vi.mock("./syncInstitutionalAuthority.server", () => ({
  syncInstitutionalAuthority: (...args: unknown[]) => syncInstitutionalAuthority(...args),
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
      partner_id: "studio-demo",
      policy_id: "policy-demo-v1",
      policy_version: 1,
      status: "active",
      updated_at: "2026-12-19T00:00:00.000Z",
      environment: "sandbox",
    };
    getLaunchpadApplicationForPartner.mockResolvedValue(app);
    syncInstitutionalAuthority.mockResolvedValue({ ok: true });

    const result = await bindSandboxInstitutionalAuthorityAfterProvision({
      applicationId: app.id,
      partnerId: app.partner_id,
      logContext: "test",
    });

    expect(result).toEqual({ ok: true });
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

  it("fail-closed when sync rejects binding", async () => {
    getLaunchpadApplicationForPartner.mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000102",
      partner_id: "p1",
      policy_id: "policy",
      policy_version: 1,
      status: "active",
      updated_at: "2026-12-19T00:00:00.000Z",
      environment: "sandbox",
    });
    syncInstitutionalAuthority.mockResolvedValue({ ok: false, code: "institutional_authority_conflict" });

    const result = await bindSandboxInstitutionalAuthorityAfterProvision({
      applicationId: "00000000-0000-4000-8000-000000000102",
      partnerId: "p1",
      logContext: "test",
    });

    expect(result).toEqual({ ok: false, code: "institutional_authority_conflict" });
  });
});