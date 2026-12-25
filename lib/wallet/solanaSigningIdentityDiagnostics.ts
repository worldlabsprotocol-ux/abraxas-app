// FILE: lib/wallet/solanaSigningIdentityDiagnostics.ts
// Dev-safe structured logs at wallet identity boundaries (no secrets).

import type { PreferredSolanaWalletId } from "./solanaWalletDiscovery";
import type { SolanaSigningIdentitySource } from "./resolveSolanaSigningIdentity";
import type { SolanaSiteAuthSnapshot } from "./solanaWalletSiteAuthorization";
import { readInjectableSolanaProvider } from "./readInjectableSolanaProvider";

export type SolanaIdentityBoundaryEvent =
  | "injectable_snapshot"
  | "trusted_connect"
  | "adapter_connect"
  | "adapter_wait"
  | "identity_resolved"
  | "identity_failed"
  | "challenge_fetch";

export function sanitizeWalletError(error: unknown): {
  errorName: string | null;
  errorMessage: string | null;
} {
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : String(error ?? "");
  return {
    errorName: name || null,
    errorMessage: message ? message.slice(0, 200) : null,
  };
}

export function readInjectablePresenceSnapshot(walletId: PreferredSolanaWalletId): {
  providerPresent: boolean;
  injectableConnected: boolean;
  publicKeyReadable: boolean;
  publicKeyPrefix: string | null;
} {
  const provider = readInjectableSolanaProvider(walletId);
  const raw = provider?.publicKey;
  let publicKeyPrefix: string | null = null;
  if (raw && typeof raw === "object" && "toBase58" in raw && typeof raw.toBase58 === "function") {
    const full = raw.toBase58();
    publicKeyPrefix = full ? `${full.slice(0, 4)}…` : null;
  } else if (typeof raw === "string" && raw.length > 8) {
    publicKeyPrefix = `${raw.slice(0, 4)}…`;
  }
  return {
    providerPresent: Boolean(provider),
    injectableConnected: Boolean(provider?.isConnected),
    publicKeyReadable: Boolean(publicKeyPrefix),
    publicKeyPrefix,
  };
}

export function logSolanaSigningIdentityBoundary(
  event: SolanaIdentityBoundaryEvent,
  detail: Record<string, string | boolean | null | undefined>,
): void {
  if (typeof console === "undefined" || !console.info) return;
  if (process.env.NODE_ENV === "production") return;
  console.info("[abraxas solana-signing-identity]", { event, ...detail });
}

export function formatSiteAuthForLog(snapshot: SolanaSiteAuthSnapshot): Record<string, boolean> {
  return {
    reactPublicKey: snapshot.reactPublicKey,
    reactConnected: snapshot.reactConnected,
    adapterPublicKey: snapshot.adapterPublicKey,
    adapterConnected: snapshot.adapterConnected,
    injectablePublicKey: snapshot.injectablePublicKey,
    injectableConnected: snapshot.injectableConnected,
  };
}

export function formatIdentitySource(
  source: SolanaSigningIdentitySource | null,
): string | null {
  return source;
}