// FILE: lib/wallet/readInjectableSolanaProvider.ts

import type { PreferredSolanaWalletId } from "./solanaWalletDiscovery";

export type InjectableSolanaProvider = {
  connect?: (options?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey?: unknown } | unknown>;
  isConnected?: boolean;
  publicKey?: unknown;
  signMessage?: (
    message: Uint8Array,
  ) => Promise<{ signature: Uint8Array; publicKey?: unknown } | Uint8Array>;
};

export function readInjectableSolanaProvider(
  walletId: PreferredSolanaWalletId,
): InjectableSolanaProvider | null {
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