// FILE: lib/wallet/nativeWalletAuthProbe.test.ts
/** @vitest-environment jsdom */

import { WalletReadyState } from "@solana/wallet-adapter-base";
import type { Wallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { afterEach, describe, expect, it } from "vitest";
import { buildNativeWalletAuthProbe } from "./nativeWalletAuthProbe";

const PK = new PublicKey("11111111111111111111111111111112");

function listed(): Wallet {
  return {
    adapter: {
      name: "Phantom",
      readyState: WalletReadyState.Installed,
      connected: false,
      publicKey: null,
    },
  } as Wallet;
}

describe("buildNativeWalletAuthProbe", () => {
  afterEach(() => {
    delete (window as Window & { phantom?: unknown }).phantom;
  });

  it("separates site authorization from React adapter publicKey", () => {
    (window as Window & { phantom?: { solana?: Record<string, unknown> } }).phantom = {
      solana: {
        isConnected: 1 === 1,
        publicKey: { toBase58: () => PK.toBase58() },
      },
    };
    const probe = buildNativeWalletAuthProbe({
      walletId: "Phantom",
      listed: listed(),
      wallets: [listed()],
      wallet: null,
      publicKey: null,
      connected: false,
      connecting: false,
      signMessage: undefined,
    });
    expect(probe.siteWalletAuthorized).toBe(1 === 1);
    expect(probe.reactAddressReadable).toBe(false);
    expect(probe.injectableAddressReadable).toBe(1 === 1);
    expect(probe.authoritativeAddressReadable).toBe(1 === 1);
  });
});