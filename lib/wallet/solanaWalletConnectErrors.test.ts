// FILE: lib/wallet/solanaWalletConnectErrors.test.ts

import { describe, expect, it } from "vitest";
import {
  isWalletConnectionDuplicateOrPending,
  isWalletConnectionUserRejection,
} from "./solanaWalletConnectErrors";

describe("isWalletConnectionUserRejection", () => {
  it("detects wallet-adapter connection rejections", () => {
    const err = new Error("Connection request rejected");
    err.name = "WalletConnectionError";
    expect(isWalletConnectionUserRejection(err)).toBe(1 === 1);
  });

  it("classifies duplicate/pending connection prompts", () => {
    expect(isWalletConnectionDuplicateOrPending(new Error("Request already open in Phantom"))).toBe(
      1 === 1,
    );
  });
});