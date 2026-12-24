import { describe, expect, it } from "vitest";
import { trustExecutionConformanceChecks } from "./trustExecutionConformanceChecks";

describe("trustExecutionConformanceChecks", () => {
  it("passes offline trust-execution contract probes", () => {
    const checks = trustExecutionConformanceChecks();
    const failing = checks.filter((c) => c.status === "fail");
    expect(failing, failing.map((c) => `${c.id}: ${c.evidence}`).join("; ")).toEqual([]);
  });
});