"use client";
// FILE: lib/wallet/passportSolanaAuthClient.ts
// Challenge → sign → verify with interruption controls (no secret logging).

import { signWalletMessageWithControls } from "@/lib/auth/ephemeralWallet/walletMessageSignAttempt";
import { HOLDER_AUTH_ACTIONS } from "@/lib/auth/holderSubject/contract";
import type { WalletVerifyAttempt } from "./walletVerifyAttempt";

export type PassportSolanaAuthResult =
  | { ok: true }
  | { ok: false; code: string; phase: "challenge" | "sign" | "verify" };

function networkOrAbortFailure(
  error: unknown,
  phase: "challenge" | "sign" | "verify",
): PassportSolanaAuthResult {
  if (error instanceof DOMException && error.name === "AbortError") {
    return { ok: false, code: "aborted", phase };
  }
  if (error instanceof Error && /abort/i.test(error.name)) {
    return { ok: false, code: "aborted", phase };
  }
  return { ok: false, code: "network_error", phase };
}

export async function runPassportSolanaWalletAuth(input: {
  walletAddress: string;
  signMessage: (message: Uint8Array) => Promise<Uint8Array>;
  intendedAction: typeof HOLDER_AUTH_ACTIONS.partnerVerify | typeof HOLDER_AUTH_ACTIONS.passportSignIn;
  solanaNetwork?: string;
  attempt?: WalletVerifyAttempt;
  onPhase?: (phase: "sign" | "verify") => void;
}): Promise<PassportSolanaAuthResult> {
  const solanaNetwork = input.solanaNetwork ?? process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet";
  const isStale = () => input.attempt?.isStale() ?? false;

  if (isStale()) return { ok: false, code: "stale", phase: "challenge" };

  let challengeRes: Response;
  let challengeBody: {
    ok?: boolean;
    challenge?: { challenge_id: string; message: string };
    code?: string;
  };
  try {
    challengeRes = await fetch("/api/auth/passport-solana/challenge", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        wallet_address: input.walletAddress,
        solana_network: solanaNetwork,
        intended_action: input.intendedAction,
      }),
      signal: input.attempt?.abort.signal,
    });
    challengeBody = await challengeRes.json() as typeof challengeBody;
  } catch (error) {
    if (isStale()) return { ok: false, code: "stale", phase: "challenge" };
    return networkOrAbortFailure(error, "challenge");
  }
  if (isStale()) return { ok: false, code: "stale", phase: "challenge" };
  if (!challengeRes.ok || !challengeBody.challenge) {
    return { ok: false, code: challengeBody.code ?? "challenge_failed", phase: "challenge" };
  }

  input.attempt?.bindChallenge(challengeBody.challenge.challenge_id);

  input.onPhase?.("sign");
  const signed = await signWalletMessageWithControls({
    message: challengeBody.challenge.message,
    signMessage: input.signMessage,
    signal: input.attempt?.abort.signal,
    isStale,
  });
  if (isStale()) return { ok: false, code: "stale", phase: "sign" };
  if (!signed.ok) {
    return { ok: false, code: signed.code, phase: "sign" };
  }
  const signature = Buffer.from(signed.signatureBytes).toString("base64");

  if (isStale()) return { ok: false, code: "stale", phase: "sign" };
  if (input.attempt && !input.attempt.canCommitChallenge(challengeBody.challenge.challenge_id)) {
    return { ok: false, code: "stale", phase: "verify" };
  }

  input.onPhase?.("verify");
  let verifyRes: Response;
  let verifyBody: { ok?: boolean; code?: string };
  try {
    verifyRes = await fetch("/api/auth/passport-solana/verify", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        challenge_id: challengeBody.challenge.challenge_id,
        wallet_address: input.walletAddress,
        solana_network: solanaNetwork,
        signature,
        intended_action: input.intendedAction,
      }),
      signal: input.attempt?.abort.signal,
    });
    verifyBody = await verifyRes.json() as { ok?: boolean; code?: string };
  } catch (error) {
    if (isStale()) return { ok: false, code: "stale", phase: "verify" };
    return networkOrAbortFailure(error, "verify");
  }
  if (isStale()) return { ok: false, code: "stale", phase: "verify" };
  if (!verifyRes.ok || !verifyBody.ok) {
    return { ok: false, code: verifyBody.code ?? "verify_failed", phase: "verify" };
  }

  window.dispatchEvent(new Event("abraxas:holder-session"));
  return { ok: true };
}
