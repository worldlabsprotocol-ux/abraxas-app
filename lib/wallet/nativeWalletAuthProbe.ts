// FILE: lib/wallet/nativeWalletAuthProbe.ts
// Development diagnostics for native Solana wallet auth (no secrets, no production auth).

import type { Wallet } from "@solana/wallet-adapter-react";
import type { PublicKey } from "@solana/web3.js";
import { coerceSolanaPublicKeyBase58 } from "./coerceSolanaPublicKeyBase58";
import type { PreferredSolanaWalletId } from "./solanaWalletDiscovery";
import { readInjectableSolanaProvider } from "./readInjectableSolanaProvider";
import {
  isSolanaSiteAuthorized,
  readSolanaSiteAuthSnapshot,
  type SolanaSiteAuthSnapshot,
} from "./solanaWalletSiteAuthorization";
import {
  readInjectableWalletAddressBase58,
  readListedAdapterWalletAddressBase58,
  type ResolveSolanaSigningIdentityDiagnostic,
} from "./resolveSolanaSigningIdentity";
import { resolveSolanaSigningContext } from "./resolveSolanaSigningContext";
import type { WalletSignMessageFn } from "./waitForWalletSigningContext";

export type NativeWalletAuthLayer =
  | "injectable_provider"
  | "wallet_adapter_listed"
  | "wallet_adapter_react"
  | "abraxis_native_session";

export type NativeWalletAuthProbeSnapshot = {
  walletId: PreferredSolanaWalletId;
  siteAuth: SolanaSiteAuthSnapshot;
  siteWalletAuthorized: boolean;
  injectableAddressReadable: boolean;
  injectableAddressPrefix: string | null;
  adapterAddressReadable: boolean;
  adapterAddressPrefix: string | null;
  reactAddressReadable: boolean;
  reactAddressPrefix: string | null;
  reactConnected: boolean;
  adapterConnected: boolean;
  injectableConnected: boolean;
  connecting: boolean;
  hasInjectableSignMessage: boolean;
  hasAdapterSignMessage: boolean;
  hasReactSignMessage: boolean;
  authoritativeAddressReadable: boolean;
  authoritativeAddressPrefix: string | null;
};

function addressPrefix(address: string | null): string | null {
  if (!address) return null;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function buildNativeWalletAuthProbe(input: {
  walletId: PreferredSolanaWalletId;
  listed: Wallet | null;
  wallets: Wallet[];
  wallet: Wallet | null;
  publicKey: PublicKey | null;
  connected: boolean;
  connecting: boolean;
  signMessage: WalletSignMessageFn | undefined;
}): NativeWalletAuthProbeSnapshot {
  const siteAuth = readSolanaSiteAuthSnapshot({
    walletId: input.walletId,
    listed: input.listed,
    reactPublicKey: Boolean(input.publicKey),
    reactConnected: input.connected,
  });
  const injectableAddress = readInjectableWalletAddressBase58(input.walletId);
  const adapterAddress = readListedAdapterWalletAddressBase58(input.listed);
  const reactAddress = input.publicKey ? coerceSolanaPublicKeyBase58(input.publicKey) : null;
  const ctx = resolveSolanaSigningContext({
    publicKey: input.publicKey,
    signMessage: input.signMessage,
    wallet: input.wallet,
    wallets: input.wallets,
    preferredWalletId: input.walletId,
  });
  const provider = readInjectableSolanaProvider(input.walletId);
  const authoritative =
    reactAddress ?? adapterAddress ?? injectableAddress ?? null;

  return {
    walletId: input.walletId,
    siteAuth,
    siteWalletAuthorized: isSolanaSiteAuthorized(siteAuth),
    injectableAddressReadable: Boolean(injectableAddress),
    injectableAddressPrefix: addressPrefix(injectableAddress),
    adapterAddressReadable: Boolean(adapterAddress),
    adapterAddressPrefix: addressPrefix(adapterAddress),
    reactAddressReadable: Boolean(reactAddress),
    reactAddressPrefix: addressPrefix(reactAddress),
    reactConnected: input.connected,
    adapterConnected: Boolean(input.listed?.adapter.connected),
    injectableConnected: Boolean(provider?.isConnected),
    connecting: input.connecting,
    hasInjectableSignMessage: Boolean(provider?.signMessage),
    hasAdapterSignMessage: Boolean(
      ctx.signMessage
        ?? (input.listed?.adapter as { signMessage?: unknown } | undefined)?.signMessage,
    ),
    hasReactSignMessage: Boolean(input.signMessage),
    authoritativeAddressReadable: Boolean(authoritative),
    authoritativeAddressPrefix: addressPrefix(authoritative),
  };
}

export function formatResolveDiagnosticForProbe(
  diagnostic: ResolveSolanaSigningIdentityDiagnostic,
): Record<string, boolean> {
  return {
    reactHadPublicKey: diagnostic.reactHadPublicKey,
    adapterHadPublicKey: diagnostic.adapterHadPublicKey,
    injectableHadPublicKey: diagnostic.injectableHadPublicKey,
    siteWalletAuthorized: diagnostic.siteWalletAuthorized,
    trustedConnectAttempted: diagnostic.trustedConnectAttempted,
    adapterConnectAttempted: diagnostic.adapterConnectAttempted,
    waitedForAdapter: diagnostic.waitedForAdapter,
  };
}

/** Browser-only transition log; no-op in production builds. */
export function logNativeWalletAuthProbeTransition(
  event: string,
  detail: Record<string, string | boolean | null>,
): void {
  if (typeof console === "undefined" || !console.info) return;
  if (process.env.NODE_ENV === "production") return;
  console.info("[abraxas native-wallet-auth-probe]", { event, ...detail });
}