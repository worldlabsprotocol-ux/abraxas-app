import { HYBRID_SUITE, type Pin } from "../src/experimentalHybrid";
import { checkpointWireDigest } from "../src/experimentalCheckpointDistribution";
import { encode } from "./experimentalHybrid";
import { checkpointFixture } from "./experimentalHybridCheckpoint";
import { freshnessFixture, freshnessPolicy, freshnessRequest, witness } from "./experimentalCheckpointDistribution";
import { ids, keyPair, publicKeys, signatures, successionFixture } from "./experimentalHybridSuccession";

type State = "active" | "revoked";
const commitSigner = keyPair();
export function accountabilityFixture() {
  const f = successionFixture({ issuer: "fixture-issuer", environment: "sandbox", tenant: "accountability-fixture", audience: "app", policy: "policy" });
  const floor = { pin: f.previous.pin, consumedApprovals: [] };
  const witnessPin = { scope: floor.pin.context, id: "fixture-witness", keys: freshnessPolicy.witnessKeys };
  function build(sequence: number, state: State, source?: { pin: Pin; checkpointDigest: string; state: State; revision: number }, rival = false, portable?: Uint8Array, attestor = commitSigner, retainedCommit?: Uint8Array) {
    const target = rival ? f.rival : f.next;
    const approval = rival ? "approval-rival" : "approval-8";
    const checkpoint = portable ?? encode(checkpointFixture(f, floor, target, [rival ? f.conflicting : f.first], [approval]));
    const { now } = f;
    const digest = checkpointWireDigest(checkpoint);
    const request = freshnessRequest(now);
    const body = { version: 1, suite: HYBRID_SUITE, scope: target.pin.context, checkpointDigest: digest,
      epoch: target.pin.epoch, policyDigest: target.pin.policyDigest, state };
    const committed = source ?? { pin: target.pin, checkpointDigest: digest, state, revision: 9 };
    const seal = (purpose: string, fields: object, keys: typeof witness) => {
      const signed = { ...fields, keyIds: ids(keys) };
      const transcript = Buffer.concat([Buffer.from("abraxas:experimental-witness-accountability:v1:" + purpose + "\0"), encode(signed)]);
      return encode({ body: signed, signatures: signatures(transcript, keys) });
    };
    const commitEvidence = retainedCommit ?? seal("committed-state", { ...body, scope: committed.pin.context, epoch: committed.pin.epoch,
      policyDigest: committed.pin.policyDigest, checkpointDigest: committed.checkpointDigest, state: committed.state,
      revision: committed.revision }, attestor);
    const observation = seal("observation", { ...body, witness: witnessPin.id, sequence,
      commitDigest: checkpointWireDigest(commitEvidence), ...request, observedAt: now }, witness);
    return { observation, commitEvidence, witness: witnessPin, commitKeys: publicKeys(attestor), minimumCommittedRevision: 9, delivery: {
      checkpoint, attestation: encode(freshnessFixture(checkpoint, request, { state })),
      floor, governanceKeys: f.governanceKeys, now, policy: freshnessPolicy, request,
    } };
  }
  return { f, floor, witnessPin, build };
}
