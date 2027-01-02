import { describe, expect, it, vi } from "vitest";

const { nextVersion } = vi.hoisted(() => ({
  nextVersion: vi.fn(async () => 2 as number | { error: string }),
}));

vi.mock("@abraxas/independent-verifier", () => ({
  RECEIPT_STATUS_STATEMENT_DOCUMENT: "status", RECEIPT_STATUS_STATEMENT_SCHEMA_VERSION: "1",
  signReceiptStatusStatementForTests: ({ payload }: { payload: Record<string, unknown> }) => ({ payload }),
}));
vi.mock("./statusVersionCheckpoint", () => ({
  nextSignedStatusVersion: (...args: unknown[]) => nextVersion(...args),
}));
vi.mock("@/lib/decisionReceipts/views", () => ({ resolveReceiptStatus: () => "active" }));

import { publishSignedReceiptStatusFromSovereignEvaluation } from "./publishSignedReceiptStatus";
import type { DecisionReceiptRecord } from "@/lib/decisionReceipts/types";
import type { SovereignCurrentValidityResult } from "../sovereignCurrentValidity/evaluate";

const record = { id: "dr_withdrawn", partner_id: "partner-a", policy_id: "policy-a",
  policy_version: 2, decision_context: "sandbox_only" } as DecisionReceiptRecord;
const evaluation = { store_available: true, checked_at: new Date().toISOString(),
  lifecycle_status: "revoked", invalidation_reasons: ["receipt_revoked"],
  superseded: false, claims_current: false, evidence_current: false,
} as SovereignCurrentValidityResult;
const env = { ABRAXAS_STATUS_SIGNER_PRIVATE_JWK: JSON.stringify({ kty: "OKP" }) };

describe("signed status after sovereign withdrawal", () => {
  it("publishes revoked status even when the exported receipt row was previously active", async () => {
    const result = await publishSignedReceiptStatusFromSovereignEvaluation({
      record, evaluation, signedIssuerAuthorityEnvironment: "demo", env,
    });
    expect(result).toHaveProperty("payload.receipt_status", "revoked");
  });

  it("does not sign a misleading active statement when validity is indeterminate", async () => {
    const result = await publishSignedReceiptStatusFromSovereignEvaluation({
      record, evaluation: { ...evaluation, lifecycle_status: "invalidated" },
      signedIssuerAuthorityEnvironment: "demo", env,
    });
    expect(result).toMatchObject({
      ok: false,
      reason: "authoritative_validity_indeterminate",
      invalidation_reasons: ["receipt_revoked"],
    });
  });

  it("does not sign status when the checkpoint write fails", async () => {
    nextVersion.mockResolvedValueOnce({ error: "checkpoint_write_failed" });
    const result = await publishSignedReceiptStatusFromSovereignEvaluation({
      record,
      evaluation: { ...evaluation, lifecycle_status: "active", invalidation_reasons: [] },
      signedIssuerAuthorityEnvironment: "production",
      env,
    });
    expect(result).toEqual({ ok: false, reason: "checkpoint_write_failed" });
    expect(result).not.toHaveProperty("payload");
  });
});
