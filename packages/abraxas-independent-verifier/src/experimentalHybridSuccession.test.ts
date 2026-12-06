import { describe, expect, it } from "vitest";
import { verifyHybridSuccessionChain as verify } from "./experimentalHybridSuccession";
import { encode } from "../test/experimentalHybrid";
import { keyPair, policyFixture, successionFixture, transition } from "../test/experimentalHybridSuccession";

describe("experimental hybrid succession", () => {
  it("follows a complete consecutive chain from an authenticated pin offline", () => {
    const f = successionFixture();
    expect(verify(encode([f.first, f.second]), f.previous.pin, f.governanceKeys, f.now))
      .toEqual({ pin: f.later.pin, approvalIds: ["approval-8", "approval-9"] });
    expect(verify(encode([f.second]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
    expect(verify(encode([f.first]), f.next.pin, f.governanceKeys, f.now)).toBeNull();
    expect(verify(encode([f.conflicting]), f.next.pin, f.governanceKeys, f.now)).toBeNull();
    expect(verify(encode([transition(f.previous, f.later, f.governance, "signed-skip")]),
      f.previous.pin, f.governanceKeys, f.now)).toBeNull();
  });

  it.each(["previous", "governance", "possession"] as const)("requires both purpose-bound signatures from %s", role => {
    const f = successionFixture();
    for (const algorithm of ["ed25519", "ml-dsa-65"] as const) {
      const missing = structuredClone(f.first);
      Reflect.deleteProperty(missing[role], algorithm);
      expect(verify(encode([missing]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
    }
    const spliced = { ...f.first, [role]: f.conflicting[role] };
    expect(verify(encode([spliced]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
  });

  it.each(["issuer", "tenant", "environment", "audience", "policy"] as const)("rejects fully signed transitions for the wrong %s", field => {
    const f = successionFixture();
    const next = policyFixture(8, keyPair(), { ...f.next.pin.context, [field]: "different" });
    const step = transition(f.previous, next, f.governance, "wrong-scope");
    expect(verify(encode([step]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
  });

  it("rejects a wrong governance signer, altered scope or successor artifact, and invalid timing", () => {
    const f = successionFixture();
    const unauthorized = transition(f.previous, f.next, keyPair(), "unauthorized");
    expect(verify(encode([unauthorized]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
    expect(verify(encode([{ ...f.first, successorKeys: f.rival.pin.rootKeys }]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
    expect(verify(encode([{ ...f.first, successorPolicy: f.rival.artifact }]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
    expect(verify(encode([f.first]), f.previous.pin, f.governanceKeys, 199)).toBeNull();
    expect(verify(encode([f.first]), f.previous.pin, f.governanceKeys, 200)).not.toBeNull();
    expect(verify(encode([f.first]), f.previous.pin, f.governanceKeys, 2000)).toBeNull();
  });

  it("requires the exact predecessor policy to be active at activation and execution", () => {
    const f = successionFixture();
    const expired = policyFixture(7, f.previous.keys, f.previous.pin.context, { issuedAt: 100, expiresAt: 900 });
    const futureAtActivation = policyFixture(7, f.previous.keys, f.previous.pin.context, { issuedAt: 201, expiresAt: 3000 });
    for (const predecessor of [expired, futureAtActivation]) {
      const step = transition(predecessor, f.next, f.governance, "bad-predecessor-window");
      expect(verify(encode([step]), predecessor.pin, f.governanceKeys, f.now)).toBeNull();
    }
    const substituted = { ...f.first, previousPolicy: expired.artifact };
    expect(verify(encode([substituted]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
  });
  it("rejects repeated approval identifiers inside an otherwise valid chain", () => {
    const f = successionFixture();
    const replay = transition(f.next, f.later, f.governance, "approval-8", 300);
    expect(verify(encode([f.first, replay]), f.previous.pin, f.governanceKeys, f.now)).toBeNull();
  });
});
