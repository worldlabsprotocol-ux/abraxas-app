import { createHash, createPublicKey, verify } from "node:crypto";
import { canonicalizeJson } from "./canonical";

export const HYBRID_SUITE = "ed25519+ml-dsa-65:v1";
export const MAX_HYBRID_BUNDLE_BYTES = 65_536;
const algorithms = ["ed25519", "ml-dsa-65"] as const;
type Algorithm = typeof algorithms[number];
export type Pair<T> = Record<Algorithm, T>;
type Context = {
  issuer: string; environment: string; tenant: string; audience: string; policy: string;
};
type Purpose = "suite_policy" | "issuer_authority" | "receipt" | "signed_status";
type Data = Record<string, unknown>;
type Body = {
  version: 1; suite: typeof HYBRID_SUITE; purpose: Purpose; context: Context;
  epoch: number; issuedAt: number; expiresAt: number; keyIds: Pair<string>; payload: Data;
};
type Envelope = { body: Body; signatures: Pair<string> };
export type Pin = {
  context: Context;
  epoch: number;
  policyDigest: string;
  rootKeys: Pair<string>;
};

const suites = {
  ed25519: { publicBytes: 44, signatureBytes: 64 },
  "ml-dsa-65": { publicBytes: 1974, signatureBytes: 3309 },
} as const;

export function shape(value: unknown, keys: readonly string[]): value is Data {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function pair(value: unknown): value is Pair<string> {
  return shape(value, algorithms) && algorithms.every(a => typeof value[a] === "string");
}

export function context(value: unknown): value is Context {
  const keys = ["issuer", "environment", "tenant", "audience", "policy"];
  return shape(value, keys) && keys.every(key => identifier(value[key]));
}

export function identifier(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value);
}

export function digest(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

export function integer(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function decode(value: string, bytes: number): Buffer {
  if (value.length !== Math.ceil(bytes * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(value)) throw Error();
  const decoded = Buffer.from(value, "base64url");
  if (decoded.length !== bytes || decoded.toString("base64url") !== value) throw Error();
  return decoded;
}

function isPayload(p: unknown, purpose: Purpose): p is Data {
  switch (purpose) {
    case "suite_policy":
      return shape(p, ["authorityKeys", "statusKeys", "statusMaxAgeMs"]) &&
        pair(p.authorityKeys) && pair(p.statusKeys) &&
        integer(p.statusMaxAgeMs) && p.statusMaxAgeMs > 0;
    case "issuer_authority":
      return shape(p, ["receiptKeys", "state"]) && pair(p.receiptKeys) &&
        (p.state === "active" || p.state === "revoked");
    case "receipt":
      return shape(p, ["nonce", "evidenceDigest", "authorityDigest"]) &&
        identifier(p.nonce) && digest(p.evidenceDigest) && digest(p.authorityDigest);
    case "signed_status":
      return shape(p, ["receiptDigest", "state"]) && digest(p.receiptDigest) &&
        (p.state === "active" || p.state === "revoked");
  }
}

function readEnvelope(value: unknown, purpose: Purpose, pin: Pin): Envelope {
  if (!shape(value, ["body", "signatures"]) || !pair(value.signatures)) throw Error();
  const body = value.body;
  if (!shape(body, ["version", "suite", "purpose", "context", "epoch", "issuedAt", "expiresAt", "keyIds", "payload"]) ||
      body.version !== 1 || body.suite !== HYBRID_SUITE || body.purpose !== purpose ||
      !context(body.context) || canonicalizeJson(body.context) !== canonicalizeJson(pin.context) ||
      body.epoch !== pin.epoch || !integer(body.issuedAt) || !integer(body.expiresAt) ||
      body.issuedAt >= body.expiresAt || !pair(body.keyIds) || !isPayload(body.payload, purpose)) throw Error();
  return { body: body as Body, signatures: value.signatures };
}

function transcript(body: Body): Buffer {
  return Buffer.from("abraxas:experimental-hybrid-artifact:v1\0" + canonicalizeJson(body), "utf8");
}

function bodyDigest(body: Body): string {
  return createHash("sha256").update(transcript(body)).digest("hex");
}

function verifyBoth(envelope: Envelope, keys: Pair<string>): void {
  verifyHybridDetached(transcript(envelope.body), keys, envelope.body.keyIds, envelope.signatures);
}

export function verifyHybridDetached(message: Uint8Array, keys: Pair<string>, keyIds: Pair<string>, signatures: Pair<string>): void {
  for (const algorithm of algorithms) {
    const format = suites[algorithm];
    const der = decode(keys[algorithm], format.publicBytes);
    const key = createPublicKey({ key: der, format: "der", type: "spki" });
    const keyId = createHash("sha256").update(algorithm + "\0").update(der).digest("hex");
    if (key.asymmetricKeyType !== algorithm || !der.equals(key.export({ format: "der", type: "spki" })) ||
        keyId !== keyIds[algorithm] ||
        !verify(null, message, key, decode(signatures[algorithm], format.signatureBytes))) throw Error();
  }
}

function active(body: Body, now: number): boolean {
  return body.issuedAt <= now && now < body.expiresAt;
}

export function verifyPinnedHybridPolicy(value: unknown, pin: Pin, now: number, authorizedAt = now): void {
  const policy = readEnvelope(value, "suite_policy", pin);
  if (!active(policy.body, now) || !active(policy.body, authorizedAt) || bodyDigest(policy.body) !== pin.policyDigest) throw Error();
  verifyBoth(policy, pin.rootKeys);
}

/** Offline fixture verifier for Node >=24.6. Replay consumption belongs to the caller. */
export function verifyExperimentalHybridBundle(
  wire: Uint8Array,
  pin: Pin,
  options: { now: number; expectedNonce: string },
):
  | { outcome: "invalid"; reason: "oversized" | "invalid_artifact" | "revoked" }
  | { outcome: "verified"; current: "acceptable" | "indeterminate"; receiptDigest: string } {
  if (wire.byteLength > MAX_HYBRID_BUNDLE_BYTES) return { outcome: "invalid", reason: "oversized" };
  try {
    const { now, expectedNonce } = options;
    if (!integer(now) || !identifier(expectedNonce) || !integer(pin.epoch) ||
        !context(pin.context) || pin.context.environment !== "sandbox" || !digest(pin.policyDigest) || !pair(pin.rootKeys)) throw Error();
    const json = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(wire);
    const bundle: unknown = JSON.parse(json);
    if (!shape(bundle, ["policy", "authority", "receipt", "status"])) throw Error();
    const policy = readEnvelope(bundle.policy, "suite_policy", pin);
    const authority = readEnvelope(bundle.authority, "issuer_authority", pin);
    const receipt = readEnvelope(bundle.receipt, "receipt", pin);
    const status = bundle.status === null ? null : readEnvelope(bundle.status, "signed_status", pin);
    if (canonicalizeJson(bundle) !== json) throw Error();
    if (!active(policy.body, now) || bodyDigest(policy.body) !== pin.policyDigest) throw Error();
    const approved = [pin.rootKeys, policy.body.payload.authorityKeys, policy.body.payload.statusKeys, authority.body.payload.receiptKeys] as Pair<string>[];
    if (algorithms.some(algorithm => new Set(approved.map(keys => keys[algorithm])).size !== approved.length)) throw Error();
    verifyBoth(policy, pin.rootKeys);

    verifyBoth(authority, policy.body.payload.authorityKeys as Pair<string>);
    if (authority.body.payload.state === "revoked") return { outcome: "invalid", reason: "revoked" };

    const r = receipt.body;
    if (!active(authority.body, now) || !active(r, now) ||
        authority.body.issuedAt < policy.body.issuedAt || authority.body.expiresAt > policy.body.expiresAt ||
        r.issuedAt < authority.body.issuedAt || r.expiresAt > authority.body.expiresAt ||
        r.payload.nonce !== expectedNonce || r.payload.authorityDigest !== bodyDigest(authority.body)) throw Error();
    verifyBoth(receipt, authority.body.payload.receiptKeys as Pair<string>);

    const receiptDigest = bodyDigest(r);
    if (!status) return { outcome: "verified", current: "indeterminate", receiptDigest };
    if (status.body.payload.receiptDigest !== receiptDigest || status.body.issuedAt < r.issuedAt ||
        status.body.issuedAt > now || status.body.expiresAt > policy.body.expiresAt) throw Error();
    verifyBoth(status, policy.body.payload.statusKeys as Pair<string>);
    if (status.body.payload.state === "revoked") return { outcome: "invalid", reason: "revoked" };
    const fresh = active(status.body, now) && now - status.body.issuedAt <= (policy.body.payload.statusMaxAgeMs as number);
    return { outcome: "verified", current: fresh ? "acceptable" : "indeterminate", receiptDigest };
  } catch {
    return { outcome: "invalid", reason: "invalid_artifact" };
  }
}
