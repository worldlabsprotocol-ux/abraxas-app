// FILE: lib/wallet/hydrateInjectableSolanaPublicKey.test.ts
/** @vitest-environment jsdom */

import { PublicKey } from "@solana/web3.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hydrateInjectableSolanaPublicKey,
  waitForInjectableWalletAddressBase58,
} from "./hydrateInjectableSolanaPublicKey";

const PHANTOM_PK = new PublicKey("7EqQdEhbDHQ7vYsT8GqU5hGS7UMmwUEJyXkFwrh32xHK");

describe("hydrateInjectableSolanaPublicKey", () => {
  afterEach(() => {
    delete (window as Window & { phantom?: unknown }).phantom;
    vi.useRealTimers();
  });

  it("returns immediately when injectable publicKey is already readable", async () => {
    (window as Window & { phantom?: { solana?: Record<string, unknown> } }).phantom = {
      solana: {
        isConnected: 1 === 1,
        publicKey: { toBase58: () => PHANTOM_PK.toBase58() },
        connect: vi.fn(),
      },
    };

    const result = await hydrateInjectableSolanaPublicKey({ walletId: "Phantom" });
    expect(result.ok).toBe(1 === 1);
    expect(result.method).toBe("already_readable");
    expect(result.address).toBe(PHANTOM_PK.toBase58());
    const connect = (window as Window & { phantom?: { solana?: { connect: ReturnType<typeof vi.fn> } } })
      .phantom?.solana?.connect;
    expect(connect).not.toHaveBeenCalled();
  });

  it("distinguishes genuine Phantom pending rejection from Abraxas still hydrating pubkey", async () => {
    vi.useFakeTimers();
    let releasePubkey = false;
    const connect = vi.fn(async (opts?: { onlyIfTrusted?: boolean }) => {
      expect(opts?.onlyIfTrusted).toBe(1 === 1);
      const err = new Error("Connection request already open in Phantom");
      err.name = "WalletConnectionError";
      throw err;
    });

    (window as Window & { phantom?: { solana?: Record<string, unknown> } }).phantom = {
      solana: {
        isConnected: 1 === 1,
        get publicKey() {
          if (!releasePubkey) return null;
          return { toBase58: () => PHANTOM_PK.toBase58() };
        },
        connect,
      },
    };

    const promise = hydrateInjectableSolanaPublicKey({
      walletId: "Phantom",
      maxWaitMs: 3_000,
    });

    await vi.advanceTimersByTimeAsync(80);
    releasePubkey = 1 === 1;
    await vi.advanceTimersByTimeAsync(200);

    const result = await promise;
    expect(connect).toHaveBeenCalledTimes(1);
    expect(result.trustedConnectRejected).toBe(1 === 1);
    expect(result.ok).toBe(1 === 1);
    expect(result.method).toBe("wait_after_trusted_reject");
    expect(result.address).toBe(PHANTOM_PK.toBase58());
  });

  it("polls injectable address without connect when trusted path not invoked", async () => {
    vi.useFakeTimers();
    let ticks = 0;
    (window as Window & { phantom?: { solana?: Record<string, unknown> } }).phantom = {
      solana: {
        isConnected: false,
        get publicKey() {
          ticks += 1;
          if (ticks < 3) return null;
          return { toBase58: () => PHANTOM_PK.toBase58() };
        },
        connect: vi.fn(async () => ({ publicKey: PHANTOM_PK })),
      },
    };

    const promise = waitForInjectableWalletAddressBase58({
      walletId: "Phantom",
      maxWaitMs: 2_000,
    });
    await vi.advanceTimersByTimeAsync(120);
    await expect(promise).resolves.toBe(PHANTOM_PK.toBase58());
  });
});