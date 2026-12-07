import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { HYBRID_SUITE, type Pair, type Pin } from "../src/experimentalHybrid";
import { encode } from "./experimentalHybrid";

const algs = ["ed25519", "ml-dsa-65"] as const;
const pair = <T>(fn: (a: typeof algs[number]) => T) =>
  Object.fromEntries(algs.map(a => [a, fn(a)])) as Pair<T>;
export const keyPair = () => pair(a => a === "ed25519" ? generateKeyPairSync("ed25519") : generateKeyPairSync("ml-dsa-65"));
type Keys = ReturnType<typeof keyPair>;
const der = (keys: Keys, a: typeof algs[number]) => keys[a].publicKey.export({ type: "spki", format: "der" });
export const publicKeys = (keys: Keys) => pair(a => der(keys, a).toString("base64url"));
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export const ids = (keys: Keys) => pair(a => sha(Buffer.concat([Buffer.from(a + "\0"), der(keys, a)])));
export const signatures = (bytes: Uint8Array, keys: Keys) => pair(a => sign(null, bytes, keys[a].privateKey).toString("base64url"));

export const authority = keyPair();
const status = keyPair();
const scope = { issuer: "fixture-issuer", environment: "sandbox", tenant: "tenant", audience: "app", policy: "policy" };

export function policyFixture(epoch: number, keys = keyPair(), context = scope, validity = { issuedAt: 100, expiresAt: 3000 }) {
  const body = { version: 1, suite: HYBRID_SUITE, purpose: "suite_policy", context, epoch, ...validity,
    keyIds: ids(keys), payload: { authorityKeys: publicKeys(authority), statusKeys: publicKeys(status), statusMaxAgeMs: 300 } };
  const bytes = Buffer.concat([Buffer.from("abraxas:experimental-hybrid-artifact:v1\0"), encode(body)]);
  const pin: Pin = { context, epoch, policyDigest: sha(bytes), rootKeys: publicKeys(keys) };
  return { pin, keys, artifact: { body, signatures: signatures(bytes, keys) } };
}

type PolicyFixture = ReturnType<typeof policyFixture>;
export function transition(previous: PolicyFixture, next: PolicyFixture, governance: Keys, approvalId: string, activatesAt = 200) {
  const body = {
    version: 1, suite: HYBRID_SUITE, context: next.pin.context,
    previousEpoch: previous.pin.epoch, previousDigest: previous.pin.policyDigest, previousRootIds: ids(previous.keys),
    successorEpoch: next.pin.epoch, successorDigest: next.pin.policyDigest, successorRootIds: ids(next.keys),
    governanceRootIds: ids(governance), activatesAt, expiresAt: 2000, approvalId,
  };
  const signed = (role: string, keys: Keys) =>
    signatures(Buffer.concat([Buffer.from("abraxas:experimental-hybrid-succession:v1:" + role + "\0"), encode(body)]), keys);
  return { body, previousPolicy: previous.artifact, successorKeys: next.pin.rootKeys, successorPolicy: next.artifact,
    previous: signed("previous", previous.keys), governance: signed("governance", governance),
    possession: signed("possession", next.keys) };
}

export function successionFixture(context = scope) {
  const previous = policyFixture(7, keyPair(), context), next = policyFixture(8, keyPair(), context), later = policyFixture(9, keyPair(), context), rival = policyFixture(8, keyPair(), context);
  const governance = keyPair();
  return { previous, next, later, rival, governance, governanceKeys: publicKeys(governance), now: 1000,
    first: transition(previous, next, governance, "approval-8"),
    second: transition(next, later, governance, "approval-9", 300),
    conflicting: transition(previous, rival, governance, "approval-rival") };
}
