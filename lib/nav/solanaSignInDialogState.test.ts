// FILE: lib/nav/solanaSignInDialogState.test.ts

import { describe, expect, it } from "vitest";
import {
  activeSignInStepIndex,
  mapSignInFailure,
  mapWalletConnectFailure,
  signInErrorMentionsReviewSignIn,
  signInModalTitle,
  signInStatusMessage,
} from "./solanaSignInDialogState";

describe("solanaSignInDialogState", () => {
  it("advances step index through connect → review → sign → enter", () => {
    expect(activeSignInStepIndex({ phase: "idle", walletConnected: false })).toBe(0);
    expect(activeSignInStepIndex({ phase: "connecting", walletConnected: false })).toBe(0);
    expect(activeSignInStepIndex({ phase: "connected", walletConnected: 1 === 1 })).toBe(1);
    expect(
      activeSignInStepIndex({ phase: "connected", walletConnected: false, siteWalletAuthorized: 1 === 1 }),
    ).toBe(1);
    expect(activeSignInStepIndex({ phase: "signing", walletConnected: true })).toBe(2);
    expect(activeSignInStepIndex({ phase: "verifying", walletConnected: true })).toBe(3);
    expect(activeSignInStepIndex({ phase: "success", walletConnected: true })).toBe(3);
  });

  it("uses connect title before wallet is connected", () => {
    expect(signInModalTitle({ phase: "idle", walletConnected: false })).toBe("Connect your wallet");
    expect(signInModalTitle({ phase: "connected", walletConnected: true })).toBe(
      "Sign in with your wallet",
    );
  });

  it("maps pending phases to status copy", () => {
    expect(signInStatusMessage({ phase: "connecting", walletName: "Phantom" })).toMatch(/Opening Phantom/);
    expect(signInStatusMessage({ phase: "signing", walletName: "Solflare" })).toMatch(/Solflare/);
    expect(signInStatusMessage({ phase: "verifying", walletName: null })).toBe("Verifying signature…");
  });

  it("maps connect and sign failures to explicit recovery copy", () => {
    const notReady = new Error("Wallet not ready");
    notReady.name = "WalletNotReadyError";
    expect(mapWalletConnectFailure(notReady, "Phantom")).toMatch(/Unlock Phantom/i);
    const notSelected = new Error("Wallet not selected");
    notSelected.name = "WalletNotSelectedError";
    expect(mapWalletConnectFailure(notSelected, "Phantom")).toMatch(/selection did not finish/i);
    expect(mapWalletConnectFailure(new Error("wallet_discovery_timeout"))).toMatch(/discovery timed out/i);
    expect(mapWalletConnectFailure(new Error("wallet_connect_timeout"))).toMatch(/Connection request timed out/i);
    expect(mapWalletConnectFailure(new Error("User rejected the request"))).toMatch(/dismissed/i);
    const walletErr = new Error("Connection request rejected");
    walletErr.name = "WalletConnectionError";
    const copy = mapWalletConnectFailure(walletErr, "Phantom");
    expect(copy).toMatch(/Review sign-in request/i);
    expect(signInErrorMentionsReviewSignIn(copy)).toBe(1 === 1);
    expect(mapSignInFailure({ reason: "cancelled" })).toMatch(/dismissed/i);
    expect(mapSignInFailure({ reason: "failed", code: "expired" })).toMatch(/timed out/i);
    expect(
      mapSignInFailure({
        reason: "failed",
        signFailureCode: "wallet_error",
        signFailureDetail: "Unexpected internal wallet failure",
      }),
    ).toMatch(/Unexpected internal wallet failure/);
  });
});
