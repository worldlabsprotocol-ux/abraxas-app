// FILE: lib/nav/solanaSignInDialogChrome.test.ts

import { describe, expect, it } from "vitest";
import {
  computeReadyForSignInReview,
  computeShowFailureRetry,
  computeShowReviewSignInPrimary,
  computeShowWalletGrid,
} from "./solanaSignInDialogChrome";

const REVIEW_CONNECT_ERROR =
  "Connection request was rejected or is already open in Phantom. If your wallet is already connected to this site, use Review sign-in request below — site connection is not Abraxas account sign-in.";

describe("solanaSignInDialogChrome", () => {
  it("treats review recovery copy as ready for sign-in review when a wallet is selected", () => {
    expect(
      computeReadyForSignInReview({
        walletConnected: false,
        siteWalletAuthorized: false,
        localError: REVIEW_CONNECT_ERROR,
        selectedWalletName: "Phantom",
      }),
    ).toBe(1 === 1);
  });

  it("shows Review primary on failure when site auth or recovery copy applies", () => {
    const ready = computeReadyForSignInReview({
      walletConnected: false,
      siteWalletAuthorized: 1 === 1,
      localError: null,
      selectedWalletName: "Phantom",
    });
    expect(
      computeShowReviewSignInPrimary({
        readyForSignInReview: ready,
        pendingSignInChallenge: false,
        phase: "failure",
      }),
    ).toBe(1 === 1);
    const recoveryReady = computeReadyForSignInReview({
      walletConnected: false,
      siteWalletAuthorized: false,
      localError: REVIEW_CONNECT_ERROR,
      selectedWalletName: "Phantom",
    });
    expect(
      computeShowReviewSignInPrimary({
        readyForSignInReview: recoveryReady,
        pendingSignInChallenge: false,
        phase: "connected",
      }),
    ).toBe(1 === 1);
  });

  it("hides blind Try again when Review primary is shown", () => {
    expect(
      computeShowFailureRetry({
        phase: "failure",
        showReviewPrimary: 1 === 1,
      }),
    ).toBe(false);
    expect(
      computeShowFailureRetry({
        phase: "failure",
        showReviewPrimary: false,
      }),
    ).toBe(1 === 1);
  });

  it("hides wallet grid when recovery review path is active", () => {
    expect(
      computeShowWalletGrid({
        readyForSignInReview: 1 === 1,
        phase: "connected",
      }),
    ).toBe(false);
    expect(
      computeShowWalletGrid({
        readyForSignInReview: false,
        phase: "idle",
      }),
    ).toBe(1 === 1);
  });
});