// FILE: lib/wallet/coerceSolanaPublicKeyBase58.test.ts

import { PublicKey } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { coerceSolanaPublicKeyBase58 } from "./coerceSolanaPublicKeyBase58";

describe("coerceSolanaPublicKeyBase58", () => {
  it("reads base58 from PublicKey-like toBase58()", () => {
    const pk = new PublicKey("11111111111111111111111111111112");
    expect(coerceSolanaPublicKeyBase58({ toBase58: () => pk.toBase58() })).toBe(pk.toBase58());
  });

  it("reads from raw base58 string", () => {
    const address = "7EqQdEhbDHQ7vYsT8GqU5hGS7UMmwUEJyXkFwrh32xHK";
    expect(coerceSolanaPublicKeyBase58(address)).toBe(new PublicKey(address).toBase58());
  });
});