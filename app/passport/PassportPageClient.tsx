"use client";

import { Suspense } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { AbxPageShell } from "@/components/design/AbxPageShell";
import { PassportSolanaWalletConnection } from "@/components/passport/PassportSolanaWalletConnection";
import { PassportSolanaSignInButton } from "@/components/passport/PassportSolanaSignInButton";
import { PassportSolanaWorkspace } from "@/components/passport/PassportSolanaWorkspace";
import { PartnerVerificationResumeCta } from "@/components/passport/PartnerVerificationResumeCta";
import { PublicTokenCheckPanel } from "@/components/tokenTrustCheck/PublicTokenCheckPanel";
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

  const sessionLoading = state.kind === "loading";
  const sessionUnavailable = state.kind === "unavailable";
  const walletSectionReady = !sessionLoading && !sessionUnavailable;

  return (
    <AbxPageShell accent="passport" maxWidth={720} visualAtmosphere="calm">
      <PublicTokenCheckPanel headingLevel="h1" showPassportCue={false} />

      <section
        aria-labelledby="passport-wallet-heading"
        style={{
          marginTop: "1rem",
          paddingTop: "1rem",
          borderTop: "1px solid var(--border)",
          display: "grid",
          gap: "0.65rem",
        }}
      >
        <p style={{ color: "var(--accent)", fontSize: "0.72rem", fontWeight: 700, margin: 0 }}>YOUR PASSPORT</p>
        <h2 id="passport-wallet-heading" style={{ margin: 0 }}>Connect when you need wallet-specific features.</h2>
        <p style={{ margin: 0 }}>
          {connected
            ? "Sign a message to authenticate this browser session. This step does not send a transaction, share a credential, or approve a partner action."
            : "Public token checks do not create a Passport session. Connect your Solana wallet only for wallet-specific actions. Connection alone is not authentication."}
        </p>

        <div><Btn href="/account/applications" variant="secondary" size="sm">Manage organization access</Btn></div>
        {sessionLoading ? (
          <p role="status" style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.82rem" }}>
            Checking for an existing Passport session…
          </p>
        ) : null}

        {sessionUnavailable ? (
          <StatusBanner
            tone="error"
            title="Passport session service unreachable"
            action={<Btn onClick={() => void refresh()}>Try again</Btn>}
          >
            Public Token Check still works without a session. Your wallet and records are unchanged. Retry when your connection is stable.
          </StatusBanner>
        ) : null}

        {walletSectionReady ? (
          <>
            <ol
              aria-label="Passport authentication steps"
              style={{
                margin: 0,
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

            <div style={{ display: "grid", gap: "0.65rem" }}>
              <PassportSolanaWalletConnection />
              {connected ? <PassportSolanaSignInButton onSuccess={() => void refresh()} label="Open my Passport" /> : null}
              <PartnerVerificationResumeCta />
            </div>
          </>
        ) : null}
      </section>
    </AbxPageShell>
  );
}
