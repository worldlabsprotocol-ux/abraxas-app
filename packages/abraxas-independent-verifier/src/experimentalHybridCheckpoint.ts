import { createHash } from "node:crypto";
import { canonicalizeJson } from "./canonical";
import {
  HYBRID_SUITE, digest, identifier, integer, pair, shape,
  verifyHybridDetached, verifyPinnedHybridPolicy, type Pair, type Pin,
} from "./experimentalHybrid";
import { validSuccessionPin, verifyHybridSuccessionChain } from "./experimentalHybridSuccession";

const MAX_BYTES = 600_000;
const MAX_AGE_MS = 300_000;
const algorithms = ["ed25519", "ml-dsa-65"] as const;

/** This floor must be independently authenticated and kept outside the restored store. */
export type ContinuityState = { pin: Pin; consumedApprovals: readonly string[] };

function hash(value: unknown): string {
  return createHash("sha256").update(canonicalizeJson(value), "utf8").digest("hex");
}

function validState(value: unknown): value is ContinuityState {
  if (!shape(value, ["pin", "consumedApprovals"]) || !validSuccessionPin(value.pin) ||
      !Array.isArray(value.consumedApprovals) || value.consumedApprovals.length > 2048) return false;
  const approvals: unknown[] = value.consumedApprovals;
  return approvals.every((id, index) => identifier(id) &&
    (index === 0 || (typeof approvals[index - 1] === "string" && String(approvals[index - 1]) < id)));
}

function ids(keys: Pair<string>): Pair<string> {
  if (keys.ed25519.length !== 59 || keys["ml-dsa-65"].length !== 2632) throw Error();
  const fingerprint = (algorithm: typeof algorithms[number]) =>
    createHash("sha256").update(algorithm + "\0").update(Buffer.from(keys[algorithm], "base64url")).digest("hex");
  return { ed25519: fingerprint("ed25519"), "ml-dsa-65": fingerprint("ml-dsa-65") };
}

/** Authenticate checkpoint evidence offline. Its time window cannot establish current authority. */
export function verifyHybridCheckpoint(
  wire: Uint8Array,
  trustedFloor: ContinuityState,
  governanceKeys: Pair<string>,
  now: number,
): { state: ContinuityState; transition: Uint8Array | null; currentAuthority: "indeterminate" } | null {
  if (wire.byteLength > MAX_BYTES || !integer(now) || !validState(trustedFloor) || !pair(governanceKeys)) return null;
  try {
    const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(wire);
    const value: unknown = JSON.parse(json);
    if (!shape(value, ["body", "policy", "chain", "root", "governance"]) || !pair(value.root) || !pair(value.governance) ||
        !shape(value.body, ["version", "suite", "state", "floorDigest", "chainDigest", "rootIds", "governanceIds", "issuedAt", "expiresAt"])) return null;
    const body = value.body;
    if (body.version !== 1 || body.suite !== HYBRID_SUITE || !validState(body.state) ||
        body.floorDigest !== hash(trustedFloor) || !digest(body.chainDigest) ||
        !integer(body.issuedAt) || !integer(body.expiresAt) || body.issuedAt > now ||
        now >= body.expiresAt || body.expiresAt - body.issuedAt > MAX_AGE_MS) return null;
    const state = body.state;
    let transition: Uint8Array | null = null;
    if (value.chain === null) {
      // Refresh or restore exactly the externally retained state. No chain-free advancement.
      if (hash(state) !== hash(trustedFloor)) return null;
    } else {
      if (!Array.isArray(value.chain)) return null;
      // The bounded input and depth check below protect canonicalization of untrusted chain data.
      const pending: Array<[unknown, number]> = [[value.chain, 0]];
      while (pending.length) {
        const [node, depth] = pending.pop()!;
        if (depth > 16) return null;
        if (node !== null && typeof node === "object") {
          for (const child of Object.values(node)) pending.push([child, depth + 1]);
        }
      }
      transition = Buffer.from(canonicalizeJson(value.chain), "utf8");
      const result = verifyHybridSuccessionChain(transition, trustedFloor.pin, governanceKeys, now);
      if (!result) return null;
      const approvals = [...trustedFloor.consumedApprovals, ...result.approvalIds].sort();
      if (new Set(approvals).size !== approvals.length ||
          hash(state) !== hash({ pin: result.pin, consumedApprovals: approvals })) return null;
    }
    const rootIds = ids(state.pin.rootKeys);
    const governanceIds = ids(governanceKeys);
    if (body.chainDigest !== hash(value.chain) || !pair(body.rootIds) || !pair(body.governanceIds) ||
        algorithms.some(a => rootIds[a] === governanceIds[a] || rootIds[a] !== (body.rootIds as Pair<string>)[a] ||
          governanceIds[a] !== (body.governanceIds as Pair<string>)[a])) return null;
    // A checkpoint cannot extend the authority policy's lifetime.
    verifyPinnedHybridPolicy(value.policy, state.pin, now, body.issuedAt);
    if (canonicalizeJson(value) !== json) return null;
    const bytes = canonicalizeJson(body);
    const transcript = (role: string) => Buffer.from("abraxas:experimental-hybrid-checkpoint:v1:" + role + "\0" + bytes, "utf8");
    verifyHybridDetached(transcript("root"), state.pin.rootKeys, rootIds, value.root);
    verifyHybridDetached(transcript("governance"), governanceKeys, governanceIds, value.governance);
    return { state, transition, currentAuthority: "indeterminate" };
  } catch {
    return null;
  }
}
