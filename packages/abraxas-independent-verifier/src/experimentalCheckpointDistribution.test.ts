import { describe, expect, it } from "vitest";
import { verifyDistributedCheckpoint as verify } from "./experimentalCheckpointDistribution";
import { encode } from "../test/experimentalHybrid";
import { checkpointFixture } from "../test/experimentalHybridCheckpoint";
import { freshnessFixture, freshnessPolicy, freshnessRequest } from "../test/experimentalCheckpointDistribution";
import { keyPair, publicKeys, successionFixture } from "../test/experimentalHybridSuccession";

function scenario() {
  const f = successionFixture();
  const floor = { pin: f.previous.pin, consumedApprovals: [] };
  const checkpoint = encode(checkpointFixture(f, floor, f.next, [f.first], ["approval-8"]));
  const request = freshnessRequest(f.now);
  return {
    f, input: {
      checkpoint, attestation: encode(freshnessFixture(checkpoint, request)), floor,
      governanceKeys: f.governanceKeys, request, policy: freshnessPolicy, now: f.now,
    },
  };
}

describe("transport-independent checkpoint distribution", () => {
  it("separates historical authentication from fresh witness evidence", () => {
    const { input } = scenario();
    expect(verify(input)).toMatchObject({ outcome: "authenticated_checkpoint", freshness: "freshly_attested",
      checkpoint: { currentAuthority: "indeterminate" } });
    expect(verify({ ...input, attestation: null })).toMatchObject({ freshness: "indeterminate" });
  });

  it("maintains indeterminate for expired, future, and policy-stale observations", () => {
    const { input } = scenario();
    expect(verify({ ...input, now: input.now + 60 })).toMatchObject({ freshness: "indeterminate" });
    const future = encode(freshnessFixture(input.checkpoint, input.request, { observedAt: input.now + 1 }));
    expect(verify({ ...input, attestation: future })).toMatchObject({ freshness: "indeterminate" });
    expect(verify({ ...input, policy: { ...input.policy, maxAgeMs: 20 } })).toMatchObject({ freshness: "indeterminate" });
    expect(verify({ ...input, now: input.now + 100 })).toEqual({ outcome: "invalid_checkpoint" });
  });

  it("rejects replay to another challenge, cross-checkpoint substitution and revoked freshness", () => {
    const { f, input } = scenario();
    expect(verify({ ...input, request: freshnessRequest(input.now) })).toMatchObject({ freshness: "indeterminate" });
    const other = encode(checkpointFixture(f, input.floor, f.rival, [f.conflicting], ["approval-rival"]));
    expect(verify({ ...input, checkpoint: other })).toMatchObject({ freshness: "indeterminate" });
    const revoked = encode(freshnessFixture(input.checkpoint, input.request, { state: "revoked" }));
    expect(verify({ ...input, attestation: revoked })).toMatchObject({ freshness: "revoked" });
  });

  it("requires both witness components and the independently pinned witness", () => {
    const { input } = scenario();
    for (const alg of ["ed25519", "ml-dsa-65"] as const) {
      const incomplete = freshnessFixture(input.checkpoint, input.request);
      Reflect.deleteProperty(incomplete.signatures, alg);
      expect(verify({ ...input, attestation: encode(incomplete) })).toMatchObject({ freshness: "indeterminate" });
      const tampered = freshnessFixture(input.checkpoint, input.request);
      const sig = tampered.signatures[alg];
      tampered.signatures[alg] = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
      expect(verify({ ...input, attestation: encode(tampered) })).toMatchObject({ freshness: "indeterminate" });
    }
    const unknown = encode(freshnessFixture(input.checkpoint, input.request, { keys: keyPair() }));
    expect(verify({ ...input, attestation: unknown })).toMatchObject({ freshness: "indeterminate" });
  });

  it("rejects witness keys shared with any authenticated root or governance role", () => {
    const { f, input } = scenario();
    const checkpoint = encode(checkpointFixture(f, input.floor, f.later, [f.first, f.second], ["approval-8", "approval-9"]));
    for (const keys of [f.previous.keys, f.next.keys, f.later.keys, f.governance]) {
      const attestation = encode(freshnessFixture(checkpoint, input.request, { keys }));
      expect(verify({ ...input, checkpoint, attestation,
        policy: { ...input.policy, witnessKeys: publicKeys(keys) } })).toMatchObject({ freshness: "indeterminate" });
    }
  });

  it("treats malformed witness evidence as indeterminate and never upgrades current authority", () => {
    const { f, input } = scenario();
    expect(verify({ ...input, attestation: Uint8Array.of(255) })).toMatchObject({
      freshness: "indeterminate", checkpoint: { currentAuthority: "indeterminate" },
    });
    const old = encode(checkpointFixture(f, input.floor, f.previous, null, []));
    const attestation = encode(freshnessFixture(old, input.request));
    // A witness with a lagging view can still authenticate its own observation.
    expect(verify({ ...input, checkpoint: old, attestation })).toMatchObject({
      freshness: "freshly_attested", checkpoint: { currentAuthority: "indeterminate" },
    });
    expect(verify({ ...input, checkpoint: old, attestation,
      floor: { pin: f.next.pin, consumedApprovals: ["approval-8"] } })).toEqual({ outcome: "invalid_checkpoint" });
  });
  it("cannot launder missing succession, rollback, corrupted bytes or another scope through a valid witness", () => {
    const { f, input } = scenario();
    const gap = encode(checkpointFixture(f, input.floor, f.next, null, []));
    const staleFloor = { pin: f.next.pin, consumedApprovals: ["approval-8"] };
    const wrongScope = { ...input.floor, pin: { ...input.floor.pin, context: { ...input.floor.pin.context, tenant: "other" } } };
    expect(verify({ ...input, checkpoint: gap, attestation: encode(freshnessFixture(gap, input.request)) }))
      .toEqual({ outcome: "invalid_checkpoint" });
    expect(verify({ ...input, floor: staleFloor })).toEqual({ outcome: "invalid_checkpoint" });
    expect(verify({ ...input, floor: wrongScope })).toEqual({ outcome: "invalid_checkpoint" });
    expect(verify({ ...input, checkpoint: Uint8Array.of(255) })).toEqual({ outcome: "invalid_checkpoint" });
  });
});
