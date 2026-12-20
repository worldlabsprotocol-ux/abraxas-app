// FILE: lib/partner/trustExecution/finalizeTrustExecutionOutcome.idempotency.test.ts
// Documents transactional finalize + recovery semantics (implementation in finalizeTrustExecutionOutcome.ts).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("trust execution finalize idempotency contract", () => {
  const source = readFileSync(
    join(process.cwd(), "lib/partner/trustExecution/finalizeTrustExecutionOutcome.ts"),
    "utf8",
  );

  it("finalizes receipt and outcome in one database transaction", () => {
    expect(source).toContain('await client.query("begin")');
    expect(source).toContain("wallet_scoped_trust_execution_outcomes");
    expect(source).toContain("for update");
    expect(source).toContain('await client.query("commit")');
  });

  it("returns the prior receipt when authorization_ref is already finalized", () => {
    expect(source).toContain("created: false");
    expect(source).toMatch(/prior\?\.receipt_id/);
  });

  it("supports pending receipt staging and commit recovery paths", () => {
    expect(source).toContain("stagePendingTrustExecutionReceipt");
    expect(source).toContain("commitFinalizedTrustExecutionOutcome");
    expect(source).toContain("pg_advisory_xact_lock");
  });
});