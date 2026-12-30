import { describe, expect, it, vi } from "vitest";

const querySovereignStagingPg = vi.hoisted(() => vi.fn());
const withSovereignStagingPgTransaction = vi.hoisted(() => vi.fn());
const getLaunchpadApplicationForPartner = vi.hoisted(() => vi.fn());
const syncInstitutionalAuthority = vi.hoisted(() => vi.fn());
const resolveTrustExecutionAuthorityMode = vi.hoisted(() => vi.fn());
const launchpadIsAuthoritativeApplicationScope = vi.hoisted(() => vi.fn());

vi.mock("@/lib/persistence/boundary/sovereignStagingPg.runtime", () => ({
  querySovereignStagingPg,
  withSovereignStagingPgTransaction,
}));
vi.mock("@/lib/partner/launchpad/resolveLaunchpadApplication.server", () => ({
  getLaunchpadApplicationForPartner,
}));
vi.mock("./syncInstitutionalAuthority.server", () => ({
  syncInstitutionalAuthority,
}));
vi.mock("./trustExecutionAuthorityMode", () => ({
  resolveTrustExecutionAuthorityMode,
  launchpadIsAuthoritativeApplicationScope,
}));

import { ensureCommittedReceiptLaunchpadBinding } from "./ensureCommittedReceiptLaunchpadBinding";

describe("ensureCommittedReceiptLaunchpadBinding", () => {
  it("fails closed when committed continuity is missing", async () => {
    querySovereignStagingPg.mockResolvedValueOnce({ rows: [] });
    const result = await ensureCommittedReceiptLaunchpadBinding({
      receiptId: "dr_trust_exec_fixture_8fa6962b2216",
      applicationId: "00000000-0000-4000-8000-000000000001",
      partnerId: "partner-a",
      policyId: "policy-a",
      policyVersion: 1,
    });
    expect(result).toEqual({ ok: false, code: "committed_receipt_continuity_missing" });
  });

  it("repairs a missing binding after Launchpad-authoritative sync", async () => {
    resolveTrustExecutionAuthorityMode.mockReturnValue("split_launchpad_authoritative");
    launchpadIsAuthoritativeApplicationScope.mockReturnValue(true);
    querySovereignStagingPg
      .mockResolvedValueOnce({ rows: [{ receipt_id: "dr_1" }] })
      .mockResolvedValueOnce({ rows: [] });
    getLaunchpadApplicationForPartner.mockResolvedValue({
      id: "00000000-0000-4000-8000-000000000001",
      partner_id: "partner-a",
      policy_id: "policy-a",
      policy_version: 1,
      status: "active",
      environment: "sandbox",
      updated_at: "2026-11-07T20:00:00.000Z",
    });
    syncInstitutionalAuthority.mockResolvedValue({ ok: true });
    withSovereignStagingPgTransaction.mockImplementation(async (run: (client: {
      query: ReturnType<typeof vi.fn>;
    }) => Promise<unknown>) => {
      const client = {
        query: vi.fn().mockResolvedValue({ rowCount: 1, rows: [{ receipt_id: "dr_1" }] }),
      };
      return { ok: true, value: await run(client) };
    });

    const result = await ensureCommittedReceiptLaunchpadBinding({
      receiptId: "dr_1",
      applicationId: "00000000-0000-4000-8000-000000000001",
      partnerId: "partner-a",
      policyId: "policy-a",
      policyVersion: 1,
    });
    expect(result).toEqual({ ok: true, repaired: true });
    expect(syncInstitutionalAuthority).toHaveBeenCalled();
  });
});
