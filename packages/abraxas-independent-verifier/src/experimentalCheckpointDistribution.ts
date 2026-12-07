import { createHash } from "node:crypto";
import { canonicalizeJson } from "./canonical";
import { HYBRID_SUITE, integer, pair, shape, verifyHybridDetached, type Pair } from "./experimentalHybrid";
import { verifyHybridCheckpoint, type ContinuityState } from "./experimentalHybridCheckpoint";

const MAX_CHECKPOINT_BYTES = 600_000;
const MAX_ATTESTATION_BYTES = 8_192;
const MAX_POLICY_WINDOW_MS = 30_000;

export type FreshnessRequest = { nonce: string; requestedAt: number };
export type FreshnessPolicy = { maxAgeMs: number; witnessKeys: Pair<string> };

type VerifiedCheckpoint = NonNullable<ReturnType<typeof verifyHybridCheckpoint>>;
export type DistributionResult =
  | { outcome: "invalid_checkpoint" }
  | {
    outcome: "authenticated_checkpoint";
    checkpoint: VerifiedCheckpoint;
    freshness: "indeterminate" | "freshly_attested" | "revoked";
  };

export function checkpointWireDigest(wire: Uint8Array): string {
  return createHash("sha256").update(wire).digest("hex");
}

/** Authenticate distribution bytes independently of transport. No authorization or state effects. */
export function verifyDistributedCheckpoint(input: {
  checkpoint: Uint8Array;
  attestation: Uint8Array | null;
  floor: ContinuityState;
  governanceKeys: Pair<string>;
  request: FreshnessRequest;
  policy: FreshnessPolicy;
  now: number;
}): DistributionResult {
  const { checkpoint: wire, attestation, floor, governanceKeys, request, policy, now } = input;
  if (wire.byteLength > MAX_CHECKPOINT_BYTES) return { outcome: "invalid_checkpoint" };
  const checkpoint = verifyHybridCheckpoint(wire, floor, governanceKeys, now);
  if (!checkpoint) return { outcome: "invalid_checkpoint" };
  const authenticated = { outcome: "authenticated_checkpoint", checkpoint } as const;
  const indeterminate = { ...authenticated, freshness: "indeterminate" } as const;
  if (!attestation || attestation.byteLength > MAX_ATTESTATION_BYTES ||
      !integer(policy.maxAgeMs) || policy.maxAgeMs < 1 || policy.maxAgeMs > MAX_POLICY_WINDOW_MS ||
      !integer(request.requestedAt) || request.requestedAt > now || now - request.requestedAt > policy.maxAgeMs ||
      !/^[a-f0-9]{64}$/.test(request.nonce) || !pair(policy.witnessKeys)) return indeterminate;

  try {
    const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(attestation);
    const envelope: unknown = JSON.parse(json);
    if (!shape(envelope, ["body", "signatures"]) || !pair(envelope.signatures) ||
        !shape(envelope.body, ["version", "suite", "checkpointDigest", "nonce", "requestedAt", "observedAt", "expiresAt", "state", "witnessIds"])) return indeterminate;
    const b = envelope.body;
    if (b.version !== 1 || b.suite !== HYBRID_SUITE || b.checkpointDigest !== checkpointWireDigest(wire) ||
        b.nonce !== request.nonce || b.requestedAt !== request.requestedAt ||
        !integer(b.observedAt) || b.observedAt < request.requestedAt || b.observedAt > now ||
        !integer(b.expiresAt) || b.expiresAt <= now || b.expiresAt > request.requestedAt + policy.maxAgeMs ||
        (b.state !== "active" && b.state !== "revoked") || !pair(b.witnessIds) ||
        canonicalizeJson(envelope) !== json) return indeterminate;
    for (const algorithm of ["ed25519", "ml-dsa-65"] as const) {
      if (policy.witnessKeys[algorithm] === governanceKeys[algorithm] ||
          policy.witnessKeys[algorithm] === checkpoint.state.pin.rootKeys[algorithm] ||
          policy.witnessKeys[algorithm] === floor.pin.rootKeys[algorithm]) return indeterminate;
    }
    const transcript = Buffer.from("abraxas:experimental-checkpoint-freshness:v1\0" + canonicalizeJson(b), "utf8");
    verifyHybridDetached(transcript, policy.witnessKeys, b.witnessIds, envelope.signatures);
    return { ...authenticated, freshness: b.state === "active" ? "freshly_attested" : "revoked" };
  } catch {
    return indeterminate;
  }
}
