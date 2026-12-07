import { randomBytes } from "node:crypto";
import { HYBRID_SUITE } from "../src/experimentalHybrid";
import { checkpointWireDigest, type FreshnessPolicy, type FreshnessRequest } from "../src/experimentalCheckpointDistribution";
import { encode } from "./experimentalHybrid";
import { ids, keyPair, publicKeys, signatures } from "./experimentalHybridSuccession";

export const witness = keyPair();
export const freshnessPolicy: FreshnessPolicy = { maxAgeMs: 100, witnessKeys: publicKeys(witness) };

export function freshnessRequest(now: number): FreshnessRequest {
  return { nonce: randomBytes(32).toString("hex"), requestedAt: now };
}

export function freshnessFixture(
  checkpoint: Uint8Array,
  request: FreshnessRequest,
  options: { state?: "active" | "revoked"; observedAt?: number; expiresAt?: number; keys?: typeof witness } = {},
) {
  const keys = options.keys ?? witness;
  const body = {
    version: 1, suite: HYBRID_SUITE, checkpointDigest: checkpointWireDigest(checkpoint),
    ...request, observedAt: options.observedAt ?? request.requestedAt,
    expiresAt: options.expiresAt ?? request.requestedAt + 60,
    state: options.state ?? "active", witnessIds: ids(keys),
  };
  const transcript = Buffer.concat([Buffer.from("abraxas:experimental-checkpoint-freshness:v1\0"), encode(body)]);
  return { body, signatures: signatures(transcript, keys) };
}
