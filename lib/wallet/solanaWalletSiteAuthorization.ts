// FILE: lib/wallet/solanaWalletSiteAuthorization.ts
// Site wallet authorization (extension) ≠ Abraxas native account authentication.

import type { Wallet } from "@solana/wallet-adapter-react";
import type { PreferredSolanaWalletId } from "./solanaWalletDiscovery";

type InjectableSolanaProvider = {
  isConnected?: boolean;
  publicKey?: { toBase58?: () => string; toString?: () => string } | null;
};

function readInjectableProvider(walletId: PreferredSolanaWalletId): InjectableSolanaProvider | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    phantom?: { solana?: InjectableSolanaProvider };
    solana?: InjectableSolanaProvider;
    solflare?: InjectableSolanaProvider;
  };
  if (walletId === "Phantom") {
    return w.phantom?.solana ?? w.solana ?? null;
  }
  return w.solflare ?? w.solana ?? null;
}

export type SolanaSiteAuthSnapshot = {
  walletId: PreferredSolanaWalletId;
  reactPublicKey: boolean;
  reactConnected: boolean;
  adapterPublicKey: boolean;
  adapterConnected: boolean;
  injectablePublicKey: boolean;
  injectableConnected: boolean;
};

export function readSolanaSiteAuthSnapshot(input: {
  walletId: PreferredSolanaWalletId;
  listed?: Wallet | null;
  reactPublicKey: boolean;
  reactConnected: boolean;
}): SolanaSiteAuthSnapshot {
  const adapter = input.listed?.adapter;
  const provider = readInjectableProvider(input.walletId);
  return {
    walletId: input.walletId,
    reactPublicKey: input.reactPublicKey,
    reactConnected: input.reactConnected,
    adapterPublicKey: Boolean(adapter?.publicKey),
    adapterConnected: Boolean(adapter?.connected),
    injectablePublicKey: Boolean(provider?.publicKey),
    injectableConnected: Boolean(provider?.isConnected),
  };
}

/** Wallet extension already authorized this origin (may lag React wallet-adapter context). */
export function isSolanaSiteAuthorized(snapshot: SolanaSiteAuthSnapshot): boolean {
  if (snapshot.reactPublicKey && snapshot.reactConnected) return 1 === 1;
  if (snapshot.adapterPublicKey && snapshot.adapterConnected) return 1 === 1;
  if (snapshot.injectablePublicKey || snapshot.injectableConnected) return 1 === 1;
  return false;
}

export function canProceedToSignInReview(snapshot: SolanaSiteAuthSnapshot): boolean {
  return isSolanaSiteAuthorized(snapshot);
}