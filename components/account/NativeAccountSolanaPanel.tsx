"use client";
// FILE: components/account/NativeAccountSolanaPanel.tsx

import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Btn } from "@/components/redesign/ui";
import { SolanaAccountSignInDialog } from "@/components/nav/SolanaAccountSignInDialog";
import { NATIVE_ACCOUNT_SIGN_IN_OPEN_EVENT } from "@/lib/account/nativeAccountSignInEntry";
import {
  ACCOUNT_OPERATOR_NATIVE_SIGN_IN_CTA,
  ACCOUNT_OPERATOR_NATIVE_SIGN_IN_JOURNEY_BODY,
} from "@/lib/account/accountHubCopy";

type SessionState =
  | { loading: true }
  | { loading: false; unavailable: true; authenticated: false; disabled?: boolean }
  | { loading: false; unavailable?: false; authenticated: false; authMode: "native" | "ephemeral_wallet" | null }
  | {
      loading: false;
      authenticated: true;
      unavailable?: false;
      authMode: "native" | "ephemeral_wallet";
      accountId: string | null;
      authMethod: string;
      walletAddress: string | null;
      solanaNetwork: string | null;
    };

export function NativeAccountSolanaPanel({
  onSuccess,
  hideIntro = false,
  applicationsHub = false,
  persistentAccount = false,
}: {
  onSuccess?: () => void;
  hideIntro?: boolean;
  applicationsHub?: boolean;
  persistentAccount?: boolean;
}) {
  const { publicKey } = useWallet();
  const requirePersistentAccount = applicationsHub || persistentAccount;
  const [session, setSession] = useState<SessionState>({ loading: true });
  const [signInOpen, setSignInOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const enabledJson = requirePersistentAccount ? null : (await (
        await fetch("/api/auth/native/enabled", { credentials: "same-origin" })
      ).json()) as { auth_mode?: string };
      const ephemeral = enabledJson?.auth_mode === "ephemeral_wallet";
      const sessionUrl = ephemeral ? "/api/auth/wallet/session" : "/api/auth/native/session";
      const res = await fetch(sessionUrl, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) {
        if (!ephemeral && res.status === 503) {
          const failure = await res.json().catch(() => null) as { code?: unknown } | null;
          if (failure?.code === "native_account_auth_disabled") {
            setSession({ loading: false, authenticated: false, unavailable: true, disabled: true });
            return;
          }
        }
        throw new Error("session_unavailable");
      }
      const body = (await res.json()) as {
        authenticated?: boolean;
        account_id?: string;
        auth_method?: string;
        wallet_address?: string | null;
        solana_network?: string | null;
        session_id?: string;
      };
      if (typeof body.authenticated !== "boolean") throw new Error("invalid_session_response");
      if (!body.authenticated) {
        setSession({
          loading: false,
          authenticated: false,
          authMode: ephemeral ? "ephemeral_wallet" : "native",
        });
        return;
      }
      const nativeSession = Boolean(body.account_id) || !ephemeral;
      setSession({
        loading: false,
        authenticated: true,
        authMode: nativeSession ? "native" : "ephemeral_wallet",
        accountId: nativeSession ? body.account_id ?? null : body.session_id ?? null,
        authMethod: body.auth_method ?? "solana_wallet",
        walletAddress: body.wallet_address ?? null,
        solanaNetwork: body.solana_network ?? null,
      });
    } catch {
      setSession({ loading: false, authenticated: false, unavailable: true });
    }
  }, [requirePersistentAccount]);

  useEffect(() => {
    void refresh();
    const onSession = () => void refresh();
    window.addEventListener("abraxas:native-account-session", onSession);
    window.addEventListener("abraxas:wallet-session", onSession);
    return () => {
      window.removeEventListener("abraxas:native-account-session", onSession);
      window.removeEventListener("abraxas:wallet-session", onSession);
    };
  }, [refresh]);

  useEffect(() => {
    const onOpen = () => {
      setSignInOpen(!!document); // pragma: allowlist secret
    };
    window.addEventListener(NATIVE_ACCOUNT_SIGN_IN_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(NATIVE_ACCOUNT_SIGN_IN_OPEN_EVENT, onOpen);
  }, []);

  const openSignIn = useCallback(() => {
    setSignInOpen(!!document);
  }, []);

  const signOut = useCallback(async () => {
    const url =
      session.loading === false && session.authenticated && session.authMode === "ephemeral_wallet"
        ? "/api/auth/wallet/session"
        : "/api/auth/native/session";
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(url, { method: "DELETE", credentials: "include" });
      if (!response.ok) throw new Error("sign_out_failed");
      await refresh();
      onSuccess?.();
    } catch {
      setError("We couldn’t sign you out. Try again before leaving this device.");
    } finally {
      setBusy(false);
    }
  }, [refresh, onSuccess, session]);

  if (session.loading) {
    return <p role="status" style={{ fontSize: "0.82rem", color: "var(--text-muted)" }}>Loading account…</p>;
  }

  if (session.unavailable && session.disabled) {
    return <p role="status">Account sign-in is not available here. You can still check a proof without an account.</p>;
  }

  if (session.unavailable) {
    return (
      <div>
        <p role="alert">We couldn’t check your session. Try again before signing in.</p>
        <Btn size="sm" onClick={() => {
          setSession({ loading: true });
          void refresh().then(() => onSuccess?.());
        }}>Retry account check</Btn>
      </div>
    );
  }

  if (!session.authenticated || (applicationsHub && session.authMode === "ephemeral_wallet")) {
    return (
      <>
        {applicationsHub && !hideIntro ? (
          <p
            style={{
              margin: "0 0 0.75rem",
              fontSize: "0.78rem",
              color: "var(--text-secondary)",
              lineHeight: 1.6,
            }}
          >
            {ACCOUNT_OPERATOR_NATIVE_SIGN_IN_JOURNEY_BODY}
          </p>
        ) : null}
        {!hideIntro && !requirePersistentAccount ? (
          <p style={{ margin: "0 0 0.75rem", fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.6 }}>
            Authorize with your Solana wallet to continue building. This temporary session does not create a
            permanent personal account.
          </p>
        ) : null}
        <Btn size="sm" onClick={openSignIn}>
          {applicationsHub && hideIntro ? "Sign in with your wallet" : requirePersistentAccount ? ACCOUNT_OPERATOR_NATIVE_SIGN_IN_CTA : "Continue with wallet"}
        </Btn>
        {error ? <p style={{ color: "#E0524F", fontSize: "0.72rem" }}>{error}</p> : null}
        <SolanaAccountSignInDialog
          open={signInOpen}
          persistentAccount={requirePersistentAccount}
          onClose={() => setSignInOpen(false)}
          onSuccess={() => {
            void refresh();
            onSuccess?.();
          }}
          busy={busy}
          setBusy={setBusy}
          setError={setError}
        />
      </>
    );
  }

  const linkedWallet = session.walletAddress;
  const walletLabel = linkedWallet
    ? `${linkedWallet.slice(0, 4)}…${linkedWallet.slice(-4)}`
    : publicKey
      ? `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)}`
      : "Wallet not connected in browser";
  const networkLabel = session.solanaNetwork ?? process.env.NEXT_PUBLIC_SOLANA_NETWORK ?? "devnet";
  const ephemeral = session.authMode === "ephemeral_wallet";
  const startHref = ephemeral ? "/#build-with-abraxas" : "/developers/launchpad";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.65rem" }}>
      <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-secondary)" }}>
        <strong style={{ color: "var(--text-primary)" }}>Signed in.</strong> Solana {networkLabel} · <span translate="no" className="notranslate">{walletLabel}</span>
      </p>
      {ephemeral ? (
        <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--text-muted)" }}>
          Temporary session. Expires automatically. No durable personal profile.
        </p>
      ) : session.accountId ? (
        <p style={{ margin: 0, fontSize: "0.75rem", color: "var(--text-muted)" }}>
          Account <span translate="no" className="notranslate">{session.accountId.slice(0, 16)}…</span>
        </p>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
        {!applicationsHub && (
          <>
            <Btn href={startHref} size="sm">
              Get started
            </Btn>
            <Btn href="/pricing" variant="secondary" size="sm">
              Integrate with my business
            </Btn>
          </>
        )}
        <Btn variant="ghost" size="sm" disabled={busy} onClick={() => void signOut()}>
          {busy ? "Signing out…" : "Sign out"}
        </Btn>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
