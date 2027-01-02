"use client";

import { Suspense } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { CustomerJourneyNav } from "@/components/account/CustomerJourneyNav";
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
    <AbxPageShell hidePrimaryAction accent="passport" maxWidth={720} visualAtmosphere="calm">
      <CustomerJourneyNav current="passport" />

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
        <h1 id="passport-wallet-heading" style={{ margin: 0 }}>Open your Passport</h1>
        <p style={{ margin: 0 }}>
          {connected
            ? "Sign a message to open your Passport. This does not send money, share your records, or approve a request."
            : "Connect your Solana wallet, then sign a message to open your records. You choose what to share later."}
        </p>

        {sessionLoading ? (
          <p role="status" style={{ margin: 0, color: "var(--text-muted)", fontSize: "0.82rem" }}>
            Checking for an existing Passport session…
          </p>
        ) : null}

        {sessionUnavailable ? (
          <StatusBanner
            tone="error"
            title="We couldn’t check your Passport"
            action={<Btn onClick={() => void refresh()}>Try again</Btn>}
          >
            Your wallet and records are unchanged. Try opening Passport again, or check a public token below without signing in.
          </StatusBanner>
        ) : null}

        {walletSectionReady ? (
          <>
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
      <details className="abx-home-proof-example__details" style={{ marginTop: "1.5rem" }}>
        <summary>Check a token without signing in</summary>
        <PublicTokenCheckPanel headingLevel="h2" showPassportCue={false} />
      </details>
    </AbxPageShell>
  );
}
