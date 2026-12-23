// FILE: lib/wallet/nativeSolanaSignInStateMachine.ts
// Deterministic native Solana sign-in flow (wallet layers ≠ verified account).

import type { SolanaSignInPhase } from "@/lib/nav/solanaSignInDialogState";

export type NativeSolanaSignInMachinePhase =
  | "disconnected"
  | "connecting"
  | "public_key_available"
  | "signature_requested"
  | "verified"
  | "native_session";

export function mapSignInPhaseToMachinePhase(
  phase: SolanaSignInPhase,
  input: { hasSigningPublicKey: boolean },
): NativeSolanaSignInMachinePhase {
  switch (phase) {
    case "connecting":
      return "connecting";
    case "signing":
      return "signature_requested";
    case "verifying":
      return "verified";
    case "success":
      return "native_session";
    case "connected":
    case "failure":
      return input.hasSigningPublicKey ? "public_key_available" : "disconnected";
    default:
      return input.hasSigningPublicKey ? "public_key_available" : "disconnected";
  }
}

export function machinePhaseAllowsReviewPrimary(
  machinePhase: NativeSolanaSignInMachinePhase,
): boolean {
  return machinePhase === "public_key_available" || machinePhase === "disconnected";
}

/** Site-authorized paths must not call adapter connect() from Review/Sign. */
export function shouldSkipAdapterConnectOnReview(input: {
  siteWalletAuthorized: boolean;
  connectInFlight: boolean;
  adapterConnecting: boolean;
}): boolean {
  return input.siteWalletAuthorized || input.connectInFlight || input.adapterConnecting;
}

export type NativeConnectStrategy = "none" | "skip_site_authorized" | "trusted_injectable" | "adapter_connect";

export function resolveNativeConnectStrategy(input: {
  siteWalletAuthorized: boolean;
  hasInjectableAddress: boolean;
  hasReactOrAdapterPublicKey: boolean;
  connectInFlight: boolean;
}): NativeConnectStrategy {
  if (input.connectInFlight) return "none";
  if (input.hasReactOrAdapterPublicKey) return "none";
  if (input.siteWalletAuthorized || input.hasInjectableAddress) {
    return "skip_site_authorized";
  }
  return "adapter_connect";
}

export function canAdvanceToSignatureRequested(input: {
  machinePhase: NativeSolanaSignInMachinePhase;
  hasSigningPublicKey: boolean;
  hasSignMessage: boolean;
}): boolean {
  return (
    input.hasSigningPublicKey
    && input.hasSignMessage
    && (input.machinePhase === "public_key_available"
      || input.machinePhase === "signature_requested")
  );
}

export function shouldSuppressBlindConnectRetry(input: {
  siteWalletAuthorized: boolean;
  localErrorMentionsReview: boolean;
  failureCount: number;
}): boolean {
  if (!input.siteWalletAuthorized && !input.localErrorMentionsReview) return false;
  return input.failureCount >= 1;
}

export function logNativeSignInMachineTransition(
  from: NativeSolanaSignInMachinePhase,
  to: NativeSolanaSignInMachinePhase,
  reason: string,
): void {
  if (typeof console === "undefined" || !console.info) return;
  if (process.env.NODE_ENV === "production") return;
  console.info("[abraxas native-sign-in-machine]", { from, to, reason });
}