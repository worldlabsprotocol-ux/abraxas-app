import { afterEach, describe, expect, it, vi } from "vitest";
import { recordSovereignVerificationRun } from "./verificationExecution";
import { pgGetSignedReceiptForApplication } from "./launchpadPgStore";
import type { LaunchpadApplicationRow } from "../types";
import type { PartnerHarnessCaseResult } from "../partnerTestHarness";

const mocks = vi.hoisted(() => ({
  institutionalTransaction: vi.fn(), institutionalQuery: vi.fn(),
  legacyTransaction: vi.fn(), legacyQuery: vi.fn(), activity: vi.fn(),
}));
vi.mock("@/lib/persistence/boundary/sovereignStagingPg.runtime", () => ({
  withSovereignStagingPgTransaction: mocks.institutionalTransaction,
  querySovereignStagingPg: mocks.institutionalQuery,
}));
vi.mock("@/lib/persistence/pgPool", () => ({
  withAbraxasPgTransaction: mocks.legacyTransaction, queryAbraxasPg: mocks.legacyQuery,
}));
vi.mock("../launchpadActivityRecording", () => ({ recordLaunchpadActivityEvent: mocks.activity }));

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

const app = {
  id: "f7c0e72d-f7f2-4106-83a2-cc49964743f3",
  partner_id: "fixture-partner",
  policy_id: "fixture-policy",
  policy_version: 2,
  environment: "sandbox",
  status: "active",
  updated_at: "2026-12-04T12:00:00.000Z",
} as LaunchpadApplicationRow;
const input = {
  app, partnerId: app.partner_id, scenarioId: "approved", idempotencyKey: "fixture-attempt",
  harness: {
    passed: true,
    persistence: { receipt_id: "fixture-receipt", public_payload: {}, signature: "fixture", expires_at: "2030-01-01T00:00:00Z" },
  } as PartnerHarnessCaseResult,
};

function institutional() {
  vi.stubEnv("ABRAXAS_SOVEREIGN_ENV_CLASS", "institutional");
  vi.stubEnv("ABRAXAS_PERSISTENCE_BACKEND", "supabase_postgrest");
  vi.stubEnv("ABRAXAS_SOVEREIGN_NATIVE_ACCOUNT", "0");
  vi.stubEnv("ABRAXAS_NATIVE_ACCOUNT_PG", "0");
  vi.stubEnv("ABRAXAS_PASSPORT_TRANSACTION_PG", "0");
  vi.stubEnv("ABRAXAS_PASSPORT_DATABASE_URL", undefined);
}

describe("Launchpad institutional harness binding", () => {
  it("writes through the institutional transaction and reads back using the same binding and tenant predicates", async () => {
    institutional();
    const query = vi.fn().mockResolvedValueOnce({ rows: [{ authorized: true }] }).mockResolvedValueOnce({ rows: [{ id: "request-id" }] }).mockResolvedValueOnce({ rowCount: 1 });
    mocks.institutionalTransaction.mockImplementation(async (write) => ({ ok: true, value: await write({ query }) }));
    mocks.institutionalQuery.mockResolvedValue({ rows: [{ receipt_id: "fixture-receipt" }] });

    expect(await recordSovereignVerificationRun(input)).toEqual({
      verificationRequestId: "request-id", receiptId: "fixture-receipt",
    });
    expect(query.mock.calls[0][1]).toEqual([app.id, app.partner_id, app.policy_id, 2, app.updated_at]);
    expect(query.mock.calls[0][0]).toContain("abraxas_lock_launchpad_harness_authority");
    expect(query.mock.calls[1][0]).toContain("on conflict (idempotency_key)");
    expect(query.mock.calls[2][0]).toContain("partner_launchpad_harness_receipts");
    expect(query.mock.calls[3][0]).toContain("partner_launchpad_usage_events");
    expect(mocks.activity).toHaveBeenCalledOnce();
    expect(await pgGetSignedReceiptForApplication({
      applicationId: app.id, partnerId: app.partner_id, receiptId: "fixture-receipt",
    })).toEqual({ receipt_id: "fixture-receipt" });
    expect(mocks.institutionalQuery.mock.calls[0][0]).toContain("r.partner_id = $3");
    expect(mocks.institutionalQuery.mock.calls[0][1]).toEqual(["fixture-receipt", app.id, app.partner_id]);
    expect(mocks.legacyTransaction).not.toHaveBeenCalled();
    expect(mocks.legacyQuery).not.toHaveBeenCalled();
  });

  it("rejects a missing tenant/policy binding before any writes and never falls back", async () => {
    institutional();
    const query = vi.fn().mockResolvedValue({ rows: [{ authorized: false }] });
    mocks.institutionalTransaction.mockImplementation(async (write) => {
      try { return { ok: true, value: await write({ query }) }; }
      catch { return { ok: false, error: "fixture binding failure" }; }
    });
    await expect(recordSovereignVerificationRun(input)).rejects.toThrow("harness_persistence_unavailable");
    expect(query).toHaveBeenCalledOnce();
    expect(mocks.activity).not.toHaveBeenCalled();
    expect(mocks.legacyTransaction).not.toHaveBeenCalled();
  });

  it.each([{ status: "suspended" }, { updated_at: "invalid" }])(
    "rejects invalid source authority %j before opening a transaction",
    async (override) => {
      institutional();
      await expect(recordSovereignVerificationRun({ ...input, app: { ...app, ...override } }))
        .rejects.toThrow("harness_persistence_unavailable");
      expect(mocks.institutionalTransaction).not.toHaveBeenCalled();
      expect(mocks.activity).not.toHaveBeenCalled();
    },
  );

  it.each([1, 0])("records no usage or activity when a receipt conflicts (matching rows: %s)", async (matchingRows) => {
    institutional();
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ authorized: true }] })
      .mockResolvedValueOnce({ rows: [{ id: "request-id" }] })
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rowCount: matchingRows });
    mocks.institutionalTransaction.mockImplementation(async (write) => {
      try { return { ok: true, value: await write({ query }) }; }
      catch { return { ok: false, error: "fixture receipt mismatch" }; }
    });
    if (matchingRows) {
      await expect(recordSovereignVerificationRun(input)).resolves.toEqual({
        verificationRequestId: "request-id", receiptId: "fixture-receipt",
      });
    } else {
      await expect(recordSovereignVerificationRun(input)).rejects.toThrow("harness_persistence_unavailable");
    }
    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[3][0]).toContain("verification_request_id = $2::uuid");
    expect(mocks.activity).not.toHaveBeenCalled();
  });

  it("preserves configured Passport persistence and fails closed when the institutional read fails", async () => {
    institutional();
    const receipt = { applicationId: app.id, partnerId: app.partner_id, receiptId: "fixture-receipt" };
    mocks.institutionalQuery.mockResolvedValue({ error: "internal connection detail" });
    await expect(pgGetSignedReceiptForApplication(receipt)).rejects.toThrow(/^harness_persistence_unavailable$/);
    expect(mocks.legacyQuery).not.toHaveBeenCalled();
    vi.stubEnv("ABRAXAS_PASSPORT_DATABASE_URL", "postgresql://fixture@passport.example.test/fixture");
    mocks.legacyQuery.mockResolvedValue({ rows: [] });
    expect(await pgGetSignedReceiptForApplication(receipt)).toBeNull();
    expect(mocks.legacyQuery).toHaveBeenCalledOnce();
  });
});

it("does not write a receipt or usage event when the saved request belongs to another scope", async () => {
  institutional();
  const query = vi.fn()
    .mockResolvedValueOnce({ rows: [{ authorized: true }] })
    .mockResolvedValueOnce({ rows: [] });
  mocks.institutionalTransaction.mockImplementation(async (write) => {
    try { return { ok: true, value: await write({ query }) }; }
    catch { return { ok: false, error: "fixture request mismatch" }; }
  });
  await expect(recordSovereignVerificationRun(input)).rejects.toThrow("harness_persistence_unavailable");
  expect(query).toHaveBeenCalledTimes(2);
  expect(mocks.activity).not.toHaveBeenCalled();
  expect(mocks.legacyTransaction).not.toHaveBeenCalled();
});
