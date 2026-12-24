// FILE: lib/wallet/resolveSolanaSigningIdentity.test.ts
/** @vitest-environment jsdom */

import { WalletReadyState } from "@solana/wallet-adapter-base";
import type { Wallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readInjectableWalletAddressBase58,
  resolveSolanaSigningIdentity,
} from "./resolveSolanaSigningIdentity";

const PHANTOM_PK = new PublicKey("7EqQdEhbDHQ7vYsT8GqU5hGS7UMmwUEJyXkFwrh32xHK");

function mockListed(adapterPartial: Record<string, unknown> = {}): Wallet {
  return {
    adapter: {
      name: "Phantom",
      readyState: WalletReadyState.Installed,
      connected: false,
      publicKey: null,
      ...adapterPartial,
    },
  } as Wallet;
}

describe("resolveSolanaSigningIdentity", () => {
  afterEach(() => {
    delete (window as Window & { phantom?: unknown }).phantom;
    vi.useRealTimers();
  });

  it("outcome 1: uses React publicKey after fresh adapter connect", async () => {
    const signMessage = vi.fn(async () => new Uint8Array([1]));
    const reactPk = PHANTOM_PK;
    const result = await resolveSolanaSigningIdentity({
      walletId: "Phantom",
      listed: mockListed(),
      wallets: [mockListed()],
      wallet: null,
      getReactPublicKey: () => reactPk,
      getReactSignMessage: () => signMessage,
      allowAdapterConnect: false,
    });
    expect(result.ok).toBe(1);
    if (result.ok) {
      expect(result.identity.walletAddress).toBe(reactPk.toBase58());
      expect(result.identity.source).toBe("react_wallet_adapter");
    }
  });

  it("outcome 2: site-authorized injectable pubkey without adapter connect", async () => {
    (window as Window & { phantom?: { solana?: Record<string, unknown> } }).phantom = {
      solana: {
        isConnected: 1 === 1,
        publicKey: { toBase58: () => PHANTOM_PK.toBase58() },
        signMessage: async () => ({ signature: new Uint8Array([9]) }),
        connect: vi.fn(async (opts?: { onlyIfTrusted?: boolean }) => {
          expect(opts?.onlyIfTrusted).toBe(1 === 1);
          return { publicKey: PHANTOM_PK };
        }),
      },
    };

    const connectAdapter = vi.fn();
    const result = await resolveSolanaSigningIdentity({
      walletId: "Phantom",
      listed: mockListed(),
      wallets: [mockListed()],
      wallet: null,
      getReactPublicKey: () => null,
      getReactSignMessage: () => undefined,
      getReactConnected: () => false,
      connectAdapter,
      allowAdapterConnect: false,
    });

    expect(result.ok).toBe(1);
    if (result.ok) {
      expect(result.identity.walletAddress).toBe(PHANTOM_PK.toBase58());
      expect(["injectable_provider", "injectable_trusted_connect"]).toContain(result.identity.source);
    }
    expect(connectAdapter).not.toHaveBeenCalled();
    expect(readInjectableWalletAddressBase58("Phantom")).toBe(PHANTOM_PK.toBase58());
  });

  it("hydrates injectable pubkey when site-connected but pubkey lags (trusted reject)", async () => {
    let releasePubkey = false;
    (window as Window & { phantom?: { solana?: Record<string, unknown> } }).phantom = {
      solana: {
        isConnected: 1 === 1,
        get publicKey() {
          if (!releasePubkey) return null;
          return { toBase58: () => PHANTOM_PK.toBase58() };
        },
        signMessage: async () => ({ signature: new Uint8Array([2]) }),
        connect: vi.fn(async () => {
          const err = new Error("Connection request already open in Phantom");
          err.name = "WalletConnectionError";
          throw err;
        }),
      },
    };
    vi.useFakeTimers();
    const connectAdapter = vi.fn();
    const promise = resolveSolanaSigningIdentity({
      walletId: "Phantom",
      listed: mockListed(),
      wallets: [mockListed()],
      wallet: null,
      getReactPublicKey: () => null,
      getReactSignMessage: () => undefined,
      allowAdapterConnect: false,
      connectAdapter,
      maxWaitMs: 3_000,
    });
    await vi.advanceTimersByTimeAsync(50);
    releasePubkey = 1 === 1;
    await vi.advanceTimersByTimeAsync(300);
    const result = await promise;
    vi.useRealTimers();
    expect(result.ok).toBe(1);
    if (result.ok) {
      expect(result.identity.walletAddress).toBe(PHANTOM_PK.toBase58());
    }
    expect(connectAdapter).not.toHaveBeenCalled();
  });

  it("reject path: no pubkey from any source without connect permission", async () => {
    const result = await resolveSolanaSigningIdentity({
      walletId: "Phantom",
      listed: mockListed(),
      wallets: [mockListed()],
      wallet: null,
      getReactPublicKey: () => null,
      getReactSignMessage: () => undefined,
      allowAdapterConnect: false,
      maxWaitMs: 32,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("no_wallet_address");
    }
  });

  it("outcome 3: listed adapter publicKey when React lags", async () => {
    const signMessage = vi.fn(async () => new Uint8Array([3]));
    const listed = mockListed({ publicKey: PHANTOM_PK, signMessage });
    const result = await resolveSolanaSigningIdentity({
      walletId: "Phantom",
      listed,
      wallets: [listed],
      wallet: listed,
      getReactPublicKey: () => null,
      getReactSignMessage: () => undefined,
      allowAdapterConnect: false,
    });
    expect(result.ok).toBe(1);
    if (result.ok) {
      expect(result.identity.walletAddress).toBe(PHANTOM_PK.toBase58());
      await result.identity.signMessage(new Uint8Array([0]));
      expect(signMessage).toHaveBeenCalled();
    }
  });
});