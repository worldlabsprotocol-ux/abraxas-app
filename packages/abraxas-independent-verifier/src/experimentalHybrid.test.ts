import { describe, expect, it } from "vitest";
import { backdateReceipt, encode, hybridFixture } from "../test/experimentalHybrid";
import { MAX_HYBRID_BUNDLE_BYTES, verifyExperimentalHybridBundle as verify } from "./experimentalHybrid";

describe("experimental offline hybrid verifier", () => {
  it("accepts the fully authenticated chain", () => {
    const { bundle, pin, options } = hybridFixture();
    expect(verify(encode(bundle), pin, options)).toMatchObject({ outcome: "verified", current: "acceptable" });
  });

  it.each(["policy", "authority", "receipt", "status"] as const)("requires both signatures on %s", artifact => {
    const { bundle, pin, options } = hybridFixture();
    for (const algorithm of ["ed25519", "ml-dsa-65"] as const) {
      const missing = structuredClone(bundle);
      Reflect.deleteProperty(missing[artifact].signatures, algorithm);
      expect(verify(encode(missing), pin, options).outcome).toBe("invalid");
      const tampered = structuredClone(bundle);
      const original = tampered[artifact].signatures[algorithm];
      tampered[artifact].signatures[algorithm] = (original[0] === "A" ? "B" : "A") + original.slice(1);
      expect(verify(encode(tampered), pin, options).outcome).toBe("invalid");
    }
  });

  it.each(["issuer", "environment", "tenant", "audience", "policy"] as const)("rejects mismatched %s", field => {
    const { bundle, pin, options } = hybridFixture();
    pin.context[field] = "other";
    expect(verify(encode(bundle), pin, options).outcome).toBe("invalid");
  });

  it("rejects substituted suite, root key, stale epoch, and legacy envelope", () => {
    const { bundle, pin, options } = hybridFixture();
    expect(verify(encode(bundle), { ...pin, epoch: pin.epoch + 1 }, options).outcome).toBe("invalid");
    const wrongKey = { ...pin.rootKeys, ed25519: pin.rootKeys["ml-dsa-65"] };
    expect(verify(encode(bundle), { ...pin, rootKeys: wrongKey }, options).outcome).toBe("invalid");
    const original = bundle.receipt.body.suite;
    bundle.receipt.body.suite = "ed25519:v1";
    expect(verify(encode(bundle), pin, options).outcome).toBe("invalid");
    bundle.receipt.body.suite = original;
    expect(verify(encode(bundle.receipt), pin, options).outcome).toBe("invalid");
    expect(verify(encode(bundle), pin, { ...options, expectedNonce: "replayed" }).outcome).toBe("invalid");
  });

  it.each(["authority", "status"] as const)("rejects revocation from %s", revoked => {
    const { bundle, pin, options } = hybridFixture({ revoked });
    expect(verify(encode(bundle), pin, options)).toEqual({ outcome: "invalid", reason: "revoked" });
  });

  it("rejects expired receipt and authority and keeps stale offline status indeterminate", () => {
    const { bundle, pin, options } = hybridFixture();
    expect(verify(encode(bundle), pin, { ...options, now: 1500 }).outcome).toBe("invalid");
    expect(verify(encode(bundle), pin, { ...options, now: 2100 }).outcome).toBe("invalid");
    expect(verify(encode(bundle), pin, { ...options, now: 1201 })).toMatchObject({ current: "indeterminate" });
    expect(verify(encode({ ...bundle, status: null }), pin, options)).toMatchObject({ current: "indeterminate" });
  });

  it("rejects a backdated forgery even with both receipt keys", () => {
    const { bundle, pin, options } = hybridFixture();
    expect(verify(encode({ ...bundle, receipt: backdateReceipt(bundle.receipt), status: null }), pin, options).outcome).toBe("invalid");
  });

  it("rejects oversized, invalid UTF-8, and duplicate JSON members", () => {
    const { pin, options } = hybridFixture();
    expect(verify(new Uint8Array(MAX_HYBRID_BUNDLE_BYTES + 1), pin, options)).toEqual({ outcome: "invalid", reason: "oversized" });
    expect(verify(Uint8Array.of(255), pin, options).outcome).toBe("invalid");
    const { bundle } = hybridFixture();
    const encoded = encode(bundle).toString();
    expect(verify(Buffer.from(encoded.replace('"epoch":7', '"epoch":7,"epoch":7')), pin, options).outcome).toBe("invalid");
  });
});
