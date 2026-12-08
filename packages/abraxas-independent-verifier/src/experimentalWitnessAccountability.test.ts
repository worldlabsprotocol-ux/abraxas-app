import { describe, expect, it } from "vitest";
import { verifyCommittedWitnessObservation as verify, verifyWitnessConflict as conflict } from "./experimentalWitnessAccountability";
import { accountabilityFixture } from "../test/experimentalWitnessAccountability";
import { checkpointWireDigest } from "./experimentalCheckpointDistribution";
import { checkpointFixture } from "../test/experimentalHybridCheckpoint";
import { authority, keyPair } from "../test/experimentalHybridSuccession";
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
    const retry = a.build(1, "active", undefined, false, first.delivery.checkpoint, undefined, first.commitEvidence);
    expect(retry.observation).not.toEqual(first.observation);
    expect(verify(retry)).not.toBeNull();
    expect(conflict(first.observation, retry.observation, a.witnessPin)).toBeNull();
  });

  it("commits each sequence to exact checkpoint and commit evidence bytes", () => {
    const a = accountabilityFixture();
    const first = a.build(1, "active");
    const secondCommit = a.build(1, "active", {
      pin: a.f.next.pin, checkpointDigest: checkpointWireDigest(first.delivery.checkpoint), state: "active", revision: 10,
    }, false, first.delivery.checkpoint);
    const checkpoint = encode(checkpointFixture(a.f, a.floor, a.f.next, [a.f.first], ["approval-8"], a.f.now - 1));
    const refreshed = a.build(1, "active", undefined, false, checkpoint);
    for (const valid of [first, secondCommit, refreshed]) expect(verify(valid)).not.toBeNull();
    expect(conflict(first.observation, secondCommit.observation, a.witnessPin)).toBe("sequence_equivocation");
    expect(conflict(first.observation, refreshed.observation, a.witnessPin)).toBe("sequence_equivocation");
    expect(conflict(first.observation, a.build(2, "active", undefined, false, checkpoint).observation, a.witnessPin)).toBeNull();
  });

  it("rejects commit attestor keys reused from any authenticated role", () => {
    const a = accountabilityFixture();
    for (const signer of [authority, a.f.governance, a.f.previous.keys, a.f.next.keys]) {
      expect(verify(a.build(1, "active", undefined, false, undefined, signer))).toBeNull();
    }
    const fresh = keyPair();
    const mixed = { ...fresh, ed25519: authority.ed25519 };
    expect(verify(a.build(1, "active", undefined, false, undefined, mixed))).toBeNull();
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
