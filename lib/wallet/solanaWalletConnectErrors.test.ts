// FILE: lib/wallet/solanaWalletConnectErrors.test.ts

import { describe, expect, it } from "vitest";
import { isWalletConnectionUserRejection } from "./solanaWalletConnectErrors";

describe("isWalletConnectionUserRejection", () => {
  it("detects wallet-adapter connection rejections", () => {
    const err = new Error("Connection request rejected");
    err.name = "WalletConnectionError";
    expect(isWalletConnectionUserRejection(err)).toBe(1 === 1);
  });
});