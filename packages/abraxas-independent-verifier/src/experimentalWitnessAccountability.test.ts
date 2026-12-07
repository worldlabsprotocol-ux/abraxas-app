import { describe, expect, it } from "vitest";
import { verifyCommittedWitnessObservation as verify, verifyWitnessConflict as conflict } from "./experimentalWitnessAccountability";
import { accountabilityFixture } from "../test/experimentalWitnessAccountability";
import { encode } from "../test/experimentalHybrid";

describe("offline witness accountability", () => {
  it("requires independent committed-state evidence and retains indeterminate authority", () => {
    const a = accountabilityFixture();
    const delivery = a.build(1, "active");
    expect(verify(delivery)).toMatchObject({ currentAuthority: "indeterminate", committedRevision: 9 });
    expect(verify({ ...delivery, commitEvidence: Uint8Array.of(0) })).toBeNull();
    expect(verify({ ...delivery, minimumCommittedRevision: 10 })).toBeNull();
    const wrong = a.build(1, "active", { pin: a.f.rival.pin, checkpointDigest: "a".repeat(64), state: "active", revision: 9 });
    expect(verify(wrong)).toBeNull();
    const stale = { ...delivery, delivery: { ...delivery.delivery, floor: { pin: a.f.next.pin, consumedApprovals: ["approval-8"] } } };
    expect(verify(stale)).toBeNull();
  });

  it("proves same-sequence forks and revocation contradictions independently", () => {
    const a = accountabilityFixture();
    const first = a.build(1, "active");
    const fork = a.build(1, "active", undefined, true);
    const revoked = a.build(1, "revoked");
    expect(conflict(first.observation, fork.observation, a.witnessPin)).toBe("sequence_equivocation");
    expect(conflict(first.observation, revoked.observation, a.witnessPin)).toBe("sequence_equivocation");
    expect(conflict(revoked.observation, a.build(2, "active").observation, a.witnessPin)).toBe("revocation_regression");
    expect(conflict(first.observation, first.observation, a.witnessPin)).toBeNull();
    expect(conflict(first.observation, a.build(1, "active").observation, a.witnessPin)).toBeNull();
  });

  it.each(["issuer", "tenant", "audience", "policy", "environment"] as const)("rejects mismatched %s", field => {
    const a = accountabilityFixture();
    const first = a.build(1, "active"), second = a.build(1, "revoked");
    const witness = { ...a.witnessPin, scope: { ...a.witnessPin.scope, [field]: "wrong" } };
    expect(conflict(first.observation, second.observation, witness)).toBeNull();
    expect(verify({ ...first, witness })).toBeNull();
  });

  it("rejects missing or tampered hybrid signatures from each evidence layer", () => {
    const a = accountabilityFixture();
    const active = a.build(1, "active"), revoked = a.build(1, "revoked");
    for (const field of ["observation", "commitEvidence"] as const) {
      for (const key of ["ed25519", "ml-dsa-65"]) {
        const e = JSON.parse(Buffer.from(active[field]).toString());
        delete e.signatures[key];
        const invalid = encode(e);
        expect(verify({ ...active, [field]: invalid })).toBeNull();
        if (field === "observation") expect(conflict(invalid, revoked.observation, a.witnessPin)).toBeNull();
      }
    }
  });
});
