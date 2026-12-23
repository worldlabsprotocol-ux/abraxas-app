// FILE: lib/auth/nativeAccount/nativeSolanaVerifySessionContract.test.ts
/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  completeSolanaAccountSignInWithChallenge,
  type NativeSolanaSignInChallenge,
} from "./clientSolanaAccountSignIn";

describe("native Solana verify session contract (HTTP boundary, MOCKED)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("outcome 3: posts signature to /api/auth/native/solana/verify and returns account session", async () => {
    const verify = vi.fn(async () =>
      Response.json({ ok: 1, account_id: "acc_native_1", created: false }),
    );
    vi.stubGlobal("fetch", verify);

    const challenge: NativeSolanaSignInChallenge = {
      challenge_id: "ch_contract",
      message: "Sign in to Abraxas",
      expires_at: new Date(Date.now() + 300_000).toISOString(),
      display: {
        kind: "wallet_sign_in",
        action_title: "Abraxas wallet sign-in",
        summary: "Verify",
        funds_lines: [],
        requested_by: "localhost",
        wallet_address: "11111111111111111111111111111112",
        expires_at: new Date(Date.now() + 300_000).toISOString(),
        challenge_id: "ch_contract",
      },
    };

    const result = await completeSolanaAccountSignInWithChallenge({
      challenge,
      walletAddress: "11111111111111111111111111111112",
      signMessage: async () => new Uint8Array([7, 8, 9]),
    });

    expect(Boolean(result.ok)).toBe(1 === 1);
    if (result.ok) {
      expect(result.accountId).toBe("acc_native_1");
    }
    expect(verify).toHaveBeenCalledWith(
      "/api/auth/native/solana/verify",
      expect.objectContaining({ method: "POST" }),
    );
  });
});