import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { canonicalizeJson } from "../src/canonical";
import { HYBRID_SUITE } from "../src/experimentalHybrid";

type Algorithm = "ed25519" | "ml-dsa-65";
const algorithms = ["ed25519", "ml-dsa-65"] as const;
const pair = <T>(fn: (a: Algorithm) => T) => Object.fromEntries(algorithms.map(a => [a, fn(a)])) as Record<Algorithm,T>;
const keys = () => pair(a => a === "ed25519" ? generateKeyPairSync("ed25519") : generateKeyPairSync("ml-dsa-65"));
const roots = keys(), authorities = keys(), receipts = keys(), statuses = keys();
const spki = (k: ReturnType<typeof keys>, a: Algorithm) => k[a].publicKey.export({ type: "spki", format: "der" });
const exported = (k: ReturnType<typeof keys>) => pair(a => spki(k, a).toString("base64url"));
const hash = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const context = { issuer: "fixture-issuer", environment: "sandbox", tenant: "fixture-tenant", audience: "fixture-app", policy: "fixture-policy" };

export const encode = (value: unknown) => Buffer.from(canonicalizeJson(value), "utf8");
const transcript = (body: unknown) => Buffer.concat([Buffer.from("abraxas:experimental-hybrid-artifact:v1\0"), encode(body)]);
const digest = (body: unknown) => hash(transcript(body));

function artifact<T>(purpose: string, payload: T, k: ReturnType<typeof keys>, issuedAt: number, expiresAt: number) {
  const body = {
    version: 1, suite: HYBRID_SUITE as string, purpose, context: { ...context }, epoch: 7,
    keyIds: pair(a => hash(Buffer.concat([Buffer.from(a + "\0"), spki(k, a)]))),
    payload, issuedAt, expiresAt,
  };
  return { body, signatures: pair(a => sign(null, transcript(body), k[a].privateKey).toString("base64url")) };
}

export function hybridFixture(options: { revoked?: "authority" | "status"; statusIssuedAt?: number } = {}) {
  const policy = artifact("suite_policy", {
    authorityKeys: exported(authorities), statusKeys: exported(statuses), statusMaxAgeMs: 300,
  }, roots, 100, 2400);
  const authority = artifact("issuer_authority", {
    receiptKeys: exported(receipts), state: options.revoked === "authority" ? "revoked" : "active",
  }, authorities, 200, 2100);
  const receipt = artifact("receipt", {
    nonce: "fixture-nonce", evidenceDigest: hash("fixture"), authorityDigest: digest(authority.body),
  }, receipts, 300, 1500);
  const status = artifact("signed_status", {
    receiptDigest: digest(receipt.body), state: options.revoked === "status" ? "revoked" : "active",
  }, statuses, options.statusIssuedAt ?? 900, 1600);
  return {
    bundle: { policy, authority, receipt, status },
    pin: { context: { ...context }, epoch: 7, policyDigest: digest(policy.body), rootKeys: exported(roots) },
    options: { now: 1000, expectedNonce: "fixture-nonce" },
  };
}

export function backdateReceipt(receipt: ReturnType<typeof hybridFixture>["bundle"]["receipt"]) {
  return artifact("receipt", { ...receipt.body.payload, evidenceDigest: hash("forged evidence") }, receipts, 150, 1500);
}
