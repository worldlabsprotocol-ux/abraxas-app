import { describe, expect, it } from "vitest";
import { verifyHybridCheckpoint as verify } from "./experimentalHybridCheckpoint";
import { encode } from "../test/experimentalHybrid";
import { checkpointFixture } from "../test/experimentalHybridCheckpoint";
import { keyPair, policyFixture, successionFixture, transition } from "../test/experimentalHybridSuccession";

describe("portable hybrid checkpoint", () => {
  it("verifies a complete authorized chain offline and rejects replay against a higher floor", () => {
    const f = successionFixture();
    const floor = { pin: f.previous.pin, consumedApprovals: [] };
    const old = checkpointFixture(f, floor, f.previous, null, []);
    const latest = checkpointFixture(f, floor, f.later, [f.first, f.second], ["approval-8", "approval-9"]);
    const recovered = verify(encode(latest), floor, f.governanceKeys, f.now);
    expect(recovered).toMatchObject({ state: latest.body.state, currentAuthority: "indeterminate" });
    expect(verify(encode(old), recovered!.state, f.governanceKeys, f.now)).toBeNull();
  });

  it("requires a valid chain for advancement and binds the exact approval ledger", () => {
    const f = successionFixture();
    const floor = { pin: f.previous.pin, consumedApprovals: [] };
    for (const cp of [
      checkpointFixture(f, floor, f.next, null, []),
      checkpointFixture(f, floor, f.next, [f.first], ["wrong"]),
      checkpointFixture(f, floor, f.later, [f.second], ["approval-9"]),
    ]) expect(verify(encode(cp), floor, f.governanceKeys, f.now)).toBeNull();
  });

  it("refreshes an independently authenticated floor after succession expiry without reopening that approval", () => {
    const f = successionFixture();
    const floor = { pin: f.next.pin, consumedApprovals: ["approval-8"] };
    const prior = { pin: f.previous.pin, consumedApprovals: [] };
    const now = 2100;
    const refresh = checkpointFixture(f, floor, f.next, null, ["approval-8"], now);
    expect(verify(encode(refresh), floor, f.governanceKeys, now))
      .toMatchObject({ state: floor, currentAuthority: "indeterminate" });
    expect(verify(encode(refresh), prior, f.governanceKeys, now)).toBeNull();
    const expired = checkpointFixture(f, prior, f.next, [f.first], ["approval-8"], now);
    expect(verify(encode(expired), prior, f.governanceKeys, now)).toBeNull();
    expect(verify(encode(refresh), floor, f.governanceKeys, now + 100)).toBeNull();
    const expiredPolicy = checkpointFixture(f, floor, f.next, null, ["approval-8"], 3000);
    expect(verify(encode(expiredPolicy), floor, f.governanceKeys, 3000)).toBeNull();
  });

  it.each(["issuer", "tenant", "policy", "environment"] as const)("rejects a fully signed checkpoint for another %s", field => {
    const f = successionFixture();
    const floor = { pin: f.previous.pin, consumedApprovals: [] };
    const candidate = policyFixture(8, keyPair(), { ...f.next.pin.context, [field]: "different" });
    const step = transition(f.previous, candidate, f.governance, "wrong-context");
    const cp = checkpointFixture(f, floor, candidate, [step], ["wrong-context"]);
    expect(verify(encode(cp), floor, f.governanceKeys, f.now)).toBeNull();
  });

  it.each(["root", "governance"] as const)("rejects missing and tampered %s signature components", role => {
    const f = successionFixture();
    const floor = { pin: f.previous.pin, consumedApprovals: [] };
    const cp = checkpointFixture(f, floor, f.next, [f.first], ["approval-8"]);
    for (const a of ["ed25519", "ml-dsa-65"] as const) {
      const missing = structuredClone(cp);
      Reflect.deleteProperty(missing[role], a);
      expect(verify(encode(missing), floor, f.governanceKeys, f.now)).toBeNull();
      const tampered = structuredClone(cp);
      const s = tampered[role][a];
      tampered[role][a] = (s[0] === "A" ? "B" : "A") + s.slice(1);
      expect(verify(encode(tampered), floor, f.governanceKeys, f.now)).toBeNull();
    }
  });
});
