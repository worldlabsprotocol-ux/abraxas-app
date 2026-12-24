"use client";
// FILE: app/dev/native-wallet-auth-probe/page.tsx
// Development-only wallet auth probe (not a production auth path).

import { notFound } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import type { WalletName } from "@solana/wallet-adapter-base";
import { findListedWallet } from "@/lib/wallet/connectSelectedSolanaWallet";
import {
  buildNativeWalletAuthProbe,
  formatResolveDiagnosticForProbe,
  logNativeWalletAuthProbeTransition,
  type NativeWalletAuthProbeSnapshot,
} from "@/lib/wallet/nativeWalletAuthProbe";
import { resolveAuthoritativeNativeSolanaSigningIdentity } from "@/lib/wallet/nativeSolanaSigningIdentity";
import { hydrateInjectableSolanaPublicKey } from "@/lib/wallet/hydrateInjectableSolanaPublicKey";

function DevNativeWalletAuthProbeClient() {
  const { publicKey, connected, connecting, connect, signMessage, wallet, wallets, select } =
    useWallet();
  const [snapshot, setSnapshot] = useState<NativeWalletAuthProbeSnapshot | null>(null);
  const [resolveJson, setResolveJson] = useState<string>("");

  const listed = useMemo(
    () => findListedWallet(wallets, "Phantom"),
    [wallets],
  );

  const refresh = useCallback(() => {
    const next = buildNativeWalletAuthProbe({
      walletId: "Phantom",
      listed,
      wallets,
      wallet: wallet ?? null,
      publicKey,
      connected,
      connecting,
      signMessage,
    });
    setSnapshot(next);
    logNativeWalletAuthProbeTransition("snapshot", {
      siteWalletAuthorized: next.siteWalletAuthorized,
      authoritativeAddressReadable: next.authoritativeAddressReadable,
      injectableAddressReadable: next.injectableAddressReadable,
      reactAddressReadable: next.reactAddressReadable,
    });
  }, [connected, connecting, listed, publicKey, signMessage, wallet, wallets]);

  const runHydrate = useCallback(async () => {
    const result = await hydrateInjectableSolanaPublicKey({ walletId: "Phantom" });
    logNativeWalletAuthProbeTransition("hydrate_injectable", {
      ok: result.ok,
      method: result.method,
      trustedConnectRejected: result.trustedConnectRejected,
      errorName: result.errorName,
    });
    refresh();
  }, [refresh]);

  const runResolve = useCallback(async () => {
    const result = await resolveAuthoritativeNativeSolanaSigningIdentity({
      walletId: "Phantom",
      listed,
      wallets,
      wallet: wallet ?? null,
      getReactPublicKey: () => publicKey,
      getReactSignMessage: () => signMessage ?? undefined,
      getReactConnected: () => connected,
      connectAdapter: () => connect(),
      allowAdapterConnect: false,
    });
    logNativeWalletAuthProbeTransition("resolve_identity", {
      ok: Boolean(result.ok),
      reason: result.ok ? null : result.reason,
      source: result.ok ? result.identity.source : null,
      ...formatResolveDiagnosticForProbe(result.diagnostic),
    });
    setResolveJson(
      JSON.stringify(
        result.ok
          ? {
              ok: 1,
              source: result.identity.source,
              addressPrefix: `${result.identity.walletAddress.slice(0, 4)}…`,
            }
          : { ok: 0, reason: result.reason, diagnostic: result.diagnostic },
        null,
        2,
      ),
    );
    refresh();
  }, [connect, connected, listed, publicKey, refresh, signMessage, wallet, wallets]);

  return (
    <main style={{ fontFamily: "system-ui,sans-serif", padding: 24, maxWidth: 720 }}>
      <h1>Native wallet auth probe (development)</h1>
      <p>
        Site authorization ≠ adapter connected ≠ Abraxas native account session. No secrets logged.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <button type="button" onClick={() => refresh()}>
          Refresh snapshot
        </button>
        <button type="button" onClick={() => void select("Phantom" as WalletName)}>
          Select Phantom adapter
        </button>
        <button type="button" onClick={() => void runHydrate()}>
          Run hydrateInjectableSolanaPublicKey (onlyIfTrusted + wait)
        </button>
        <button type="button" onClick={() => void runResolve()}>
          Run resolveAuthoritativeNativeSolanaSigningIdentity (no adapter connect)
        </button>
      </div>
      <pre style={{ background: "#111", color: "#eee", padding: 12, overflow: "auto" }}>
        {snapshot ? JSON.stringify(snapshot, null, 2) : "Click Refresh snapshot"}
      </pre>
      {resolveJson ? (
        <pre style={{ background: "#1a1a2e", color: "#cce", padding: 12, marginTop: 12 }}>{resolveJson}</pre>
      ) : null}
    </main>
  );
}

export default function NativeWalletAuthProbePage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }
  return <DevNativeWalletAuthProbeClient />;
}