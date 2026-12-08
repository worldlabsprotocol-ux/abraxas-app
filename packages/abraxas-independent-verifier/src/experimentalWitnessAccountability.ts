import { canonicalizeJson } from "./canonical";
import { HYBRID_SUITE, context, digest, identifier, integer, pair, shape, verifyHybridDetached, type Pair, type Pin } from "./experimentalHybrid";
import { authenticatedCheckpointRoleKeys, checkpointWireDigest, verifyDistributedCheckpoint } from "./experimentalCheckpointDistribution";

type Scope = Pin["context"];
type State = "active" | "revoked";
type Observation = {
  version: 1; suite: typeof HYBRID_SUITE; scope: Scope; witness: string; sequence: number;
  checkpointDigest: string; epoch: number; policyDigest: string; state: State; commitDigest: string;
  nonce: string; requestedAt: number; observedAt: number; keyIds: Pair<string>;
};
type WitnessPin = { scope: Scope; id: string; keys: Pair<string> };
const fields = ["version", "suite", "scope", "checkpointDigest", "epoch", "policyDigest", "state", "keyIds"] as const;
const MAX_SIGNED_BYTES = 8_192;

function signedBody(wire: Uint8Array, keys: Pair<string>, purpose: "observation" | "committed-state") {
  if (wire.byteLength > MAX_SIGNED_BYTES) return null;
  const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(wire);
  const e: unknown = JSON.parse(json);
  if (!shape(e, ["body", "signatures"]) || !pair(e.signatures)) return null;
  const extras = purpose === "observation"
    ? ["witness", "sequence", "commitDigest", "nonce", "requestedAt", "observedAt"]
    : ["revision"];
  if (!shape(e.body, [...fields, ...extras])) return null;
  const b = e.body;
  if (b.version !== 1 || b.suite !== HYBRID_SUITE || !context(b.scope) || b.scope.environment !== "sandbox" ||
      !digest(b.checkpointDigest) || !integer(b.epoch) || !digest(b.policyDigest) ||
      (b.state !== "active" && b.state !== "revoked") || !pair(b.keyIds)) return null;
  if (purpose === "observation") {
    if (!identifier(b.witness) || !integer(b.sequence) || b.sequence === 0 || !digest(b.commitDigest) ||
        !digest(b.nonce) || !integer(b.requestedAt) || !integer(b.observedAt) || b.observedAt < b.requestedAt) return null;
  } else if (!integer(b.revision) || b.revision === 0) return null;
  if (canonicalizeJson(e) !== json) return null;
  const message = Buffer.from("abraxas:experimental-witness-accountability:v1:" + purpose + "\0" + canonicalizeJson(b));
  verifyHybridDetached(message, keys, b.keyIds, e.signatures);
  return b;
}

function observation(wire: Uint8Array, pin: WitnessPin): Observation | null {
  const b = signedBody(wire, pin.keys, "observation");
  return b?.witness === pin.id && canonicalizeJson(b.scope) === canonicalizeJson(pin.scope)
    ? b as Observation : null;
}

/**
 * The two signed observation envelopes themselves are portable evidence.
 * This proves incompatible witness claims, independently of commit evidence or a wall clock.
 */
export function verifyWitnessConflict(first: Uint8Array, second: Uint8Array, pin: WitnessPin):
  "sequence_equivocation" | "revocation_regression" | null {
  try {
    const a = observation(first, pin), b = observation(second, pin);
    if (!a || !b) return null;
    if (a.sequence === b.sequence && (
      a.epoch !== b.epoch || a.policyDigest !== b.policyDigest || a.state !== b.state ||
      a.checkpointDigest !== b.checkpointDigest || a.commitDigest !== b.commitDigest
    )) return "sequence_equivocation";
    const [earlier, later] = a.sequence < b.sequence ? [a, b] : [b, a];
    if (earlier.sequence < later.sequence && earlier.epoch === later.epoch &&
        earlier.policyDigest === later.policyDigest && earlier.state === "revoked" && later.state === "active") {
      return "revocation_regression";
    }
    return null;
  } catch {
    return null;
  }
}

/** Verify the witness, transport checkpoint and independent committed-state attestation. */
export function verifyCommittedWitnessObservation(input: {
  observation: Uint8Array; commitEvidence: Uint8Array;
  witness: WitnessPin; commitKeys: Pair<string>; minimumCommittedRevision: number;
  delivery: Parameters<typeof verifyDistributedCheckpoint>[0];
}): { observation: Observation; committedRevision: number; currentAuthority: "indeterminate" } | null {
  try {
    const { witness, delivery, commitKeys, minimumCommittedRevision } = input;
    if (!integer(minimumCommittedRevision) || minimumCommittedRevision < 1) return null;
    const b = observation(input.observation, witness);
    if (!b || b.commitDigest !== checkpointWireDigest(input.commitEvidence)) return null;
    const committed = signedBody(input.commitEvidence, commitKeys, "committed-state");
    const distributed = verifyDistributedCheckpoint(delivery);
    if (!committed || distributed.outcome !== "authenticated_checkpoint" ||
        distributed.freshness !== (b.state === "active" ? "freshly_attested" : "revoked")) return null;
    const { pin } = distributed.checkpoint.state;
    const authorityRoles = authenticatedCheckpointRoleKeys(delivery.checkpoint, distributed.checkpoint, delivery.floor);
    if ((["ed25519", "ml-dsa-65"] as const).some(alg => {
      return witness.keys[alg] !== delivery.policy.witnessKeys[alg] ||
        [witness.keys, delivery.governanceKeys, ...authorityRoles].some(keys => keys[alg] === commitKeys[alg]) ||
        authorityRoles.some(keys => keys[alg] === delivery.governanceKeys[alg]);
    })) return null;
    if (b.checkpointDigest !== checkpointWireDigest(delivery.checkpoint) || b.epoch !== pin.epoch ||
        b.policyDigest !== pin.policyDigest || canonicalizeJson(b.scope) !== canonicalizeJson(pin.context) ||
        b.nonce !== delivery.request.nonce || b.requestedAt !== delivery.request.requestedAt || b.observedAt > delivery.now ||
        committed.checkpointDigest !== b.checkpointDigest || committed.epoch !== b.epoch ||
        committed.policyDigest !== b.policyDigest || committed.state !== b.state ||
        canonicalizeJson(committed.scope) !== canonicalizeJson(b.scope) || !integer(committed.revision) ||
        committed.revision < minimumCommittedRevision) return null;
    const attestation = JSON.parse(Buffer.from(delivery.attestation!).toString("utf8")) as { body: { observedAt: number } };
    if (attestation.body.observedAt !== b.observedAt) return null;
    return { observation: b, committedRevision: committed.revision, currentAuthority: "indeterminate" };
  } catch {
    return null;
  }
}
