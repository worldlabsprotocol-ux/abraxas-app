// FILE: lib/home/trustExecutionHealth.test.ts

import { describe, expect, it } from "vitest";
import { isTrustExecutionSandboxDegraded } from "./trustExecutionHealth";

describe("isTrustExecutionSandboxDegraded", () => {
  it("is degraded when harness receipts or persistence are missing", () => {
    expect(
      isTrustExecutionSandboxDegraded({
        configured: !0,
        scoped_challenge_store_ready: !0,
        harness_receipt_table: !1,
        sandbox_receipt_persistence_ready: !1,
      }),
    ).toBe(!0);
  });

  it("is ready when all sandbox persistence probes pass", () => {
    expect(
      isTrustExecutionSandboxDegraded({
        configured: !0,
        scoped_challenge_store_ready: !0,
        harness_receipt_table: !0,
        sandbox_receipt_persistence_ready: !0,
      }),
    ).toBe(!1);
  });
});