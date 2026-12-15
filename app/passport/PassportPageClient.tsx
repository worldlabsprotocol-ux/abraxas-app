"use client";

import { Suspense } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { AbxPageShell } from "@/components/design/AbxPageShell";
import { PassportSolanaWalletConnection } from "@/components/passport/PassportSolanaWalletConnection";
import { PassportSolanaSignInButton } from "@/components/passport/PassportSolanaSignInButton";
import { PassportSolanaWorkspace } from "@/components/passport/PassportSolanaWorkspace";
import { PartnerVerificationResumeCta } from "@/components/passport/PartnerVerificationResumeCta";
import { AccountAccessFirstPaint } from "@/components/product/AccountAccessFirstPaint";
import { StatusBanner } from "@/components/ui/StatusBanner";
import { Btn } from "@/components/redesign/ui";
import { useSolanaPassportSession } from "@/lib/passport/useSolanaPassportSession";

export function PassportPageClient() {
  return (
    <Suspense fallback={<AccountAccessFirstPaint />}>
      <PassportSessionRouter />
    </Suspense>
  );
}

function PassportSessionRouter() {
  const { connected } = useWallet();
  const { state, refresh } = useSolanaPassportSession();

  if (state.kind === "loading") return <AccountAccessFirstPaint />;
  if (state.kind === "unavailable") return (
    <AbxPageShell accent="passport" maxWidth={640}>
      <h1>Passport is temporarily unavailable</h1>
      <StatusBanner
        tone="error"
        title="Session service unreachable"
        action={<Btn onClick={() => void refresh()}>Try again</Btn>}
      >
        Your wallet and records are unchanged. Retry when your connection is stable. Nothing was signed or shared.
      </StatusBanner>
    </AbxPageShell>
  );
  if (state.kind === "authenticated") return (
    <PassportSolanaWorkspace
      key={state.holderSubjectId}
      holderSubjectId={state.holderSubjectId}
      onSignOut={async () => {
        const response = await fetch("/api/auth/browser-session", { method: "DELETE", credentials: "include" });
        if (!response.ok) throw new Error("sign_out_failed");
        await refresh();
      }}
    />
  );

  return (
    <AbxPageShell accent="passport" maxWidth={640} visualAtmosphere="calm">
      <p style={{ color: "var(--accent)", fontSize: "0.72rem", fontWeight: 700 }}>ABRAXAS PASSPORT</p>
      <h1>Your wallet. Your Passport.</h1>
      <p>
        {connected
          ? "Sign a message to authenticate this browser session. This step does not send a transaction, share a credential, or approve a partner action."
          : "Connect your Solana wallet first. Connection alone is not authentication."}
      </p>

      <ol
        aria-label="Passport authentication steps"
        style={{
          margin: "0 0 1rem",
          padding: "0.85rem 0.85rem 0.85rem 1.5rem",
          border: "1px solid var(--border)",
          borderRadius: 12,
          background: "var(--surface-inset)",
          color: "var(--text-secondary)",
          fontSize: "0.78rem",
          lineHeight: 1.55,
        }}
      >
        <li style={{ color: connected ? "var(--text-muted)" : "var(--text-primary)", fontWeight: connected ? 500 : 700 }}>
          Connect a Solana wallet
        </li>
        <li style={{ color: connected ? "var(--text-primary)" : "var(--text-muted)", fontWeight: connected ? 700 : 500 }}>
          Sign a message to authenticate
        </li>
        <li style={{ color: "var(--text-muted)" }}>
          Choose what to share later — authentication is not consent
        </li>
      </ol>

      {state.kind === "reconnect" ? (
        <StatusBanner tone="pending" title="Reconnect to continue this Passport">
          A Passport session is waiting for the wallet that opened it. Connect that wallet, or sign in with a different
          wallet to open its own Passport. Switching wallets does not transfer credentials.
        </StatusBanner>
      ) : null}

      <div style={{ display: "grid", gap: "0.85rem", marginTop: "0.85rem" }}>
        <PassportSolanaWalletConnection />
        {connected ? <PassportSolanaSignInButton onSuccess={() => void refresh()} label="Open my Passport" /> : null}
        <PartnerVerificationResumeCta />
      </div>
    </AbxPageShell>
  );
}
