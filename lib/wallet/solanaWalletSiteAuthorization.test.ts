// FILE: lib/wallet/solanaWalletSiteAuthorization.test.ts

import { WalletReadyState } from "@solana/wallet-adapter-base";
import type { Wallet } from "@solana/wallet-adapter-react";
import { describe, expect, it } from "vitest";
import { isSolanaSiteAuthorized, readSolanaSiteAuthSnapshot } from "./solanaWalletSiteAuthorization";

function mockWallet(): Wallet {
  return {
    adapter: {
      name: "Phantom",
      readyState: WalletReadyState.Installed,
      publicKey: null,
      connected: false,
    },
  } as Wallet;
}

describe("solanaWalletSiteAuthorization", () => {
  it("treats injectable site authorization as distinct from React wallet context", () => {
    const snapshot = readSolanaSiteAuthSnapshot({
      walletId: "Phantom",
      listed: mockWallet(),
      reactPublicKey: false,
      reactConnected: false,
    });
    expect(snapshot.injectablePublicKey).toBe(false);
    expect(isSolanaSiteAuthorized(snapshot)).toBe(false);
  });

  it("recognizes React wallet context as site-authorized", () => {
    const snapshot = readSolanaSiteAuthSnapshot({
      walletId: "Phantom",
      listed: mockWallet(),
      reactPublicKey: 1 === 1,
      reactConnected: 1 === 1,
    });
    expect(isSolanaSiteAuthorized(snapshot)).toBe(1 === 1);
  });
});