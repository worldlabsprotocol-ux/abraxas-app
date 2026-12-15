"use client";
// FILE: components/passport/PassportSolanaSignInButton.tsx

import { useCallback, useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { HOLDER_AUTH_ACTIONS } from "@/lib/auth/holderSubject/contract";
import { describeWalletVerifyRecoveryCode } from "@/lib/auth/holderAuthErrorCopy";
import { runPassportSolanaWalletAuth } from "@/lib/wallet/passportSolanaAuthClient";
import { createWalletVerifyAttempt } from "@/lib/wallet/walletVerifyAttempt";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { Btn } from "@/components/redesign/ui";

const FONT = "'Inter',system-ui,-apple-system,sans-serif";

type SignPhase = "idle" | "sign" | "verify";

export function PassportSolanaSignInButton({
  intendedAction = HOLDER_AUTH_ACTIONS.passportSignIn,
  onSuccess,
  label,
}: {
  intendedAction?: typeof HOLDER_AUTH_ACTIONS.passportSignIn | typeof HOLDER_AUTH_ACTIONS.partnerVerify;
  onSuccess?: () => void;
  label?: string;
}) {
  const { publicKey, signMessage, connected } = useWallet();
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<SignPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const attemptRef = useRef<ReturnType<typeof createWalletVerifyAttempt> | null>(null);
  const address = publicKey?.toBase58() ?? null;

  const cancel = useCallback(() => {
    attemptRef.current?.invalidate();
    attemptRef.current = null;
    setBusy(false);
    setPhase("idle");
  }, []);

  useEffect(() => {
    if (attemptRef.current) {
      cancel();
      setError("Wallet changed. Sign in again with the connected account.");
    }
    return () => attemptRef.current?.invalidate();
  }, [address, connected, cancel]);

  const authenticate = useCallback(async () => {
    if (!publicKey || !signMessage) {
      setError("Connect a Solana wallet first.");
      return;
    }
    attemptRef.current?.invalidate();
    const attempt = createWalletVerifyAttempt();
    attemptRef.current = attempt;
    setBusy(true);
    setError(null);
    setPhase("sign");

    try {
      const auth = await runPassportSolanaWalletAuth({
        walletAddress: publicKey.toBase58(),
        signMessage,
        intendedAction,
        attempt,
        onPhase: (next) => setPhase(next === "verify" ? "verify" : "sign"),
      });

      if (attempt.isStale()) return;

      if (!auth.ok) {
        if (auth.code === "aborted" || auth.code === "stale") return;
        setError(describeWalletVerifyRecoveryCode(auth.code, auth.phase));
        return;
      }
      onSuccess?.();
    } catch {
      if (attempt.isStale()) return;
      setError(describeWalletVerifyRecoveryCode("network_error", "challenge"));
    } finally {
      if (!attempt.isStale()) {
        setBusy(false);
        setPhase("idle");
        attemptRef.current = null;
      }
    }
  }, [publicKey, signMessage, intendedAction, onSuccess]);

  const phaseTitle = phase === "verify"
    ? "Verifying signature…"
    : "Awaiting wallet signature";
  const phaseBody = phase === "verify"
    ? "Abraxas is checking your signed message. This does not send a transaction or share a credential."
    : "Approve the message in your wallet. Connection alone is not authentication.";

  return (
    <div style={{ display: "grid", gap: "0.55rem" }}>
      {busy ? (
        <StatusBanner tone="pending" title={phaseTitle} loading>
          {phaseBody}
        </StatusBanner>
      ) : null}
      <button
        type="button"
        disabled={busy || !connected}
        aria-busy={busy}
        onClick={() => void authenticate()}
        style={{
          padding: "0.65rem 1rem",
          borderRadius: 10,
          border: "none",
          background: "#14F195",
          color: "#04110c",
          fontFamily: FONT,
          fontWeight: 700,
          cursor: busy ? "wait" : "pointer",
          width: "100%",
          minHeight: 44,
        }}
      >
        {busy
          ? (phase === "verify" ? "Verifying signature…" : "Review signature in your wallet")
          : (label ?? "Sign in with Solana wallet")}
      </button>
      {busy ? (
        <Btn size="sm" variant="ghost" onClick={cancel}>
          Cancel and try again
        </Btn>
      ) : null}
      {error ? (
        <StatusBanner
          tone="error"
          title="Authentication did not finish"
          action={(
            <Btn size="sm" variant="secondary" disabled={!connected || busy} onClick={() => void authenticate()}>
              Try signing again
            </Btn>
          )}
        >
          {error}
        </StatusBanner>
      ) : null}
      {!busy && !error ? (
        <p style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.72rem", lineHeight: 1.5 }}>
          Signing authenticates this browser session. It does not approve partner sharing or run a Studio action.
        </p>
      ) : null}
    </div>
  );
}
