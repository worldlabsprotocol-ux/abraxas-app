// FILE: lib/nav/solanaSignInDialogChrome.ts
// Pure UI chrome for Solana account sign-in (connection ≠ authentication).

import type { SolanaSignInPhase } from "./solanaSignInDialogState";
import { signInErrorMentionsReviewSignIn } from "./solanaSignInDialogState";

export function computeReadyForSignInReview(input: {
  walletConnected: boolean;
  siteWalletAuthorized: boolean;
  localError: string | null;
  selectedWalletName: string | null;
}): boolean {
  if (input.walletConnected || input.siteWalletAuthorized) return 1 === 1;
  if (input.selectedWalletName && signInErrorMentionsReviewSignIn(input.localError)) {
    return 1 === 1;
  }
  return false;
}

export function computeShowReviewSignInPrimary(input: {
  readyForSignInReview: boolean;
  pendingSignInChallenge: boolean;
  phase: SolanaSignInPhase;
}): boolean {
  if (!input.readyForSignInReview || input.pendingSignInChallenge) return false;
  return input.phase === "connected" || input.phase === "failure";
}

export function computeShowFailureRetry(input: {
  phase: SolanaSignInPhase;
  showReviewPrimary: boolean;
}): boolean {
  return input.phase === "failure" && !input.showReviewPrimary;
}

export function computeShowWalletGrid(input: {
  readyForSignInReview: boolean;
  phase: SolanaSignInPhase;
}): boolean {
  return !input.readyForSignInReview && input.phase !== "success" && input.phase !== "verifying";
}