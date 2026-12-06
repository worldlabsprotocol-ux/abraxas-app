import { createHash } from "node:crypto";
import { canonicalizeJson } from "./canonical";
import {
  HYBRID_SUITE, context, digest, identifier, integer, pair, shape,
  verifyHybridDetached, verifyPinnedHybridPolicy, type Pair, type Pin,
} from "./experimentalHybrid";

const MAX_CHAIN_BYTES = 524_288;
const MAX_TRANSITIONS = 16;
const algorithms = ["ed25519", "ml-dsa-65"] as const;
const bodyKeys = [
  "version", "suite", "context", "previousEpoch", "previousDigest", "previousRootIds",
  "successorEpoch", "successorDigest", "successorRootIds", "governanceRootIds",
  "activatesAt", "expiresAt", "approvalId",
] as const;

export function validSuccessionPin(value: unknown): value is Pin {
  return shape(value, ["context", "epoch", "policyDigest", "rootKeys"]) &&
    context(value.context) && value.context.environment === "sandbox" &&
    integer(value.epoch) && digest(value.policyDigest) && boundedKeys(value.rootKeys);
}

function boundedKeys(value: unknown): value is Pair<string> {
  return pair(value) && value.ed25519.length === 59 && value["ml-dsa-65"].length === 2632;
}

function fingerprints(keys: Pair<string>): Pair<string> {
  const id = (algorithm: typeof algorithms[number]) =>
    createHash("sha256").update(algorithm + "\0").update(Buffer.from(keys[algorithm], "base64url")).digest("hex");
  return { ed25519: id("ed25519"), "ml-dsa-65": id("ml-dsa-65") };
}

function matchesIds(value: unknown, ids: Pair<string>): boolean {
  return pair(value) && algorithms.every(a => value[a] === ids[a]);
}

/**
 * Verify every adjacent, still-authorized transition from an independently
 * authenticated starting pin and governance root. No persistent state is read here.
 */
export function verifyHybridSuccessionChain(
  wire: Uint8Array,
  start: Pin,
  governanceKeys: Pair<string>,
  now: number,
): { pin: Pin; approvalIds: string[] } | null {
  if (wire.byteLength > MAX_CHAIN_BYTES || !integer(now) || !validSuccessionPin(start) ||
      !boundedKeys(governanceKeys)) return null;
  try {
    const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(wire);
    const chain: unknown = JSON.parse(json);
    if (!Array.isArray(chain) || chain.length === 0 || chain.length > MAX_TRANSITIONS) return null;
    let pin = start;
    let lastActivation = -1;
    const approvals = new Set<string>();
    const governanceIds = fingerprints(governanceKeys);
    for (const step of chain as unknown[]) {
      if (!shape(step, ["body", "previousPolicy", "successorKeys", "successorPolicy", "previous", "governance", "possession"]) ||
          !boundedKeys(step.successorKeys) || !pair(step.previous) || !pair(step.governance) ||
          !pair(step.possession) || !shape(step.body, bodyKeys)) return null;
      const b = step.body;
      const previousIds = fingerprints(pin.rootKeys);
      const successorIds = fingerprints(step.successorKeys);
      if (b.version !== 1 || b.suite !== HYBRID_SUITE || !context(b.context) ||
          canonicalizeJson(b.context) !== canonicalizeJson(start.context) ||
          b.previousEpoch !== pin.epoch || b.previousDigest !== pin.policyDigest ||
          !integer(b.successorEpoch) || b.successorEpoch !== pin.epoch + 1 ||
          !digest(b.successorDigest) || !matchesIds(b.previousRootIds, previousIds) ||
          !matchesIds(b.successorRootIds, successorIds) || !matchesIds(b.governanceRootIds, governanceIds) ||
          algorithms.some(a => new Set([previousIds[a], successorIds[a], governanceIds[a]]).size !== 3) ||
          !integer(b.activatesAt) || b.activatesAt <= lastActivation || b.activatesAt > now ||
          !integer(b.expiresAt) || now >= b.expiresAt || !identifier(b.approvalId) ||
          approvals.has(b.approvalId)) return null;
      verifyPinnedHybridPolicy(step.previousPolicy, pin, now, b.activatesAt);
      const bytes = canonicalizeJson(b);
      const message = (role: "previous" | "governance" | "possession") =>
        Buffer.from("abraxas:experimental-hybrid-succession:v1:" + role + "\0" + bytes, "utf8");
      verifyHybridDetached(message("previous"), pin.rootKeys, previousIds, step.previous);
      verifyHybridDetached(message("governance"), governanceKeys, governanceIds, step.governance);
      verifyHybridDetached(message("possession"), step.successorKeys, successorIds, step.possession);
      pin = {
        context: start.context, epoch: b.successorEpoch,
        policyDigest: b.successorDigest, rootKeys: step.successorKeys,
      };
      verifyPinnedHybridPolicy(step.successorPolicy, pin, now);
      lastActivation = b.activatesAt;
      approvals.add(b.approvalId);
    }
    if (canonicalizeJson(chain) !== json) return null;
    return { pin, approvalIds: [...approvals] };
  } catch {
    return null;
  }
}
