// FILE: lib/wallet/resolveSolanaSigningIdentity.ts
// Unified wallet address + signMessage for Abraxas native sign-in (adapter may lag injectable).

import type { Wallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { coerceSolanaPublicKeyBase58 } from "./coerceSolanaPublicKeyBase58";
import type { PreferredSolanaWalletId } from "./solanaWalletDiscovery";
import { isSolanaSiteAuthorized, readSolanaSiteAuthSnapshot } from "./solanaWalletSiteAuthorization";
import { readInjectableSolanaProvider } from "./readInjectableSolanaProvider";
import { resolveSolanaSigningContext } from "./resolveSolanaSigningContext";
import { waitForSolanaWalletPublicKey } from "./connectSelectedSolanaWallet";
import {
  waitForWalletSigningContext,
  type WalletSignMessageFn,
} from "./waitForWalletSigningContext";
import { hydrateInjectableSolanaPublicKey } from "./hydrateInjectableSolanaPublicKey";
import {
  formatSiteAuthForLog,
  logSolanaSigningIdentityBoundary,
  sanitizeWalletError,
} from "./solanaSigningIdentityDiagnostics";

export type SolanaSigningIdentitySource =
  | "react_wallet_adapter"
  | "listed_adapter"
  | "injectable_provider"
  | "injectable_trusted_connect"
  | "adapter_wait";

export type ResolvedSolanaSigningIdentity = {
  walletAddress: string;
  source: SolanaSigningIdentitySource;
  publicKey: PublicKey;
  signMessage: WalletSignMessageFn;
};

export type ResolveSolanaSigningIdentityDiagnostic = {
  reactHadPublicKey: boolean;
  adapterHadPublicKey: boolean;
  injectableHadPublicKey: boolean;
  siteWalletAuthorized: boolean;
  trustedConnectAttempted: boolean;
  adapterConnectAttempted: boolean;
  waitedForAdapter: boolean;
};

export function readInjectableWalletAddressBase58(walletId: PreferredSolanaWalletId): string | null {
  const provider = readInjectableSolanaProvider(walletId);
  return coerceSolanaPublicKeyBase58(provider?.publicKey ?? null);
}

export function readListedAdapterWalletAddressBase58(listed: Wallet | null): string | null {
  if (!listed?.adapter?.publicKey) return null;
  return coerceSolanaPublicKeyBase58(listed.adapter.publicKey);
}

function injectableSignMessageFn(walletId: PreferredSolanaWalletId): WalletSignMessageFn | undefined {
  const provider = readInjectableSolanaProvider(walletId);
  if (!provider?.signMessage) return undefined;
  return async (message: Uint8Array) => {
    const signed = await provider.signMessage!(message);
    if (signed instanceof Uint8Array) return signed;
    return signed.signature;
  };
}

function signingContextFromAddress(input: {
  walletAddress: string;
  source: SolanaSigningIdentitySource;
  signMessage: WalletSignMessageFn;
}): ResolvedSolanaSigningIdentity {
  return {
    walletAddress: input.walletAddress,
    source: input.source,
    publicKey: new PublicKey(input.walletAddress),
    signMessage: input.signMessage,
  };
}

export async function resolveSolanaSigningIdentity(input: {
  walletId: PreferredSolanaWalletId;
  listed: Wallet | null;
  wallets: Wallet[];
  wallet: Wallet | null;
  getReactPublicKey: () => PublicKey | null;
  getReactSignMessage: () => WalletSignMessageFn | undefined;
  getReactConnected?: () => boolean;
  connectAdapter?: () => Promise<void>;
  /** When false, never call adapter connect() (site-authorized recovery path). */
  allowAdapterConnect?: boolean;
  maxWaitMs?: number;
}): Promise<
  | { ok: 1; identity: ResolvedSolanaSigningIdentity; diagnostic: ResolveSolanaSigningIdentityDiagnostic }
  | { ok: false; reason: "no_wallet_address" | "no_sign_message"; diagnostic: ResolveSolanaSigningIdentityDiagnostic }
> {
  const maxWaitMs = input.maxWaitMs ?? 8_000;
  const diagnostic: ResolveSolanaSigningIdentityDiagnostic = {
    reactHadPublicKey: Boolean(input.getReactPublicKey()),
    adapterHadPublicKey: Boolean(input.listed?.adapter.publicKey),
    injectableHadPublicKey: Boolean(readInjectableWalletAddressBase58(input.walletId)),
    siteWalletAuthorized: false,
    trustedConnectAttempted: false,
    adapterConnectAttempted: false,
    waitedForAdapter: false,
  };

  const snapshot = readSolanaSiteAuthSnapshot({
    walletId: input.walletId,
    listed: input.listed,
    reactPublicKey: diagnostic.reactHadPublicKey,
    reactConnected: Boolean(input.getReactConnected?.()),
  });
  diagnostic.siteWalletAuthorized = isSolanaSiteAuthorized(snapshot);

  const adapterContext = () =>
    resolveSolanaSigningContext({
      publicKey: input.getReactPublicKey(),
      signMessage: input.getReactSignMessage(),
      wallet: input.wallet,
      wallets: input.wallets,
      preferredWalletId: input.walletId,
    });

  const tryBuildFromContext = (
    source: SolanaSigningIdentitySource,
  ): ResolvedSolanaSigningIdentity | null => {
    const ctx = adapterContext();
    const address =
      (ctx.publicKey ? coerceSolanaPublicKeyBase58(ctx.publicKey) : null)
      ?? readListedAdapterWalletAddressBase58(input.listed);
    const signMessage = ctx.signMessage ?? injectableSignMessageFn(input.walletId);
    if (!address || !signMessage) return null;
    return signingContextFromAddress({ walletAddress: address, source, signMessage });
  };

  const fromReact = tryBuildFromContext("react_wallet_adapter");
  if (fromReact && diagnostic.reactHadPublicKey) {
    return { ok: 1, identity: fromReact, diagnostic };
  }

  const injectableAddress = readInjectableWalletAddressBase58(input.walletId);
  if (injectableAddress) {
    const signMessage = adapterContext().signMessage ?? injectableSignMessageFn(input.walletId);
    if (signMessage) {
      return {
        ok: 1,
        identity: signingContextFromAddress({
          walletAddress: injectableAddress,
          source: "injectable_provider",
          signMessage,
        }),
        diagnostic,
      };
    }
  }

  if (diagnostic.siteWalletAuthorized || snapshot.injectableConnected) {
    diagnostic.trustedConnectAttempted = Boolean(1); // pragma: allowlist secret
    logSolanaSigningIdentityBoundary("trusted_connect", {
      walletId: input.walletId,
      siteWalletAuthorized: diagnostic.siteWalletAuthorized,
      ...formatSiteAuthForLog(snapshot),
    });
    const hydrated = await hydrateInjectableSolanaPublicKey({
      walletId: input.walletId,
      maxWaitMs: Math.min(maxWaitMs, 5_000),
    });
    if (!hydrated.ok && hydrated.trustedConnectRejected) {
      logSolanaSigningIdentityBoundary("identity_failed", {
        walletId: input.walletId,
        stage: "trusted_connect_reject_no_pubkey",
        errorName: hydrated.errorName,
        errorMessage: hydrated.errorMessage,
        method: hydrated.method,
      });
    }
    diagnostic.injectableHadPublicKey = Boolean(readInjectableWalletAddressBase58(input.walletId));
    const trustedAddress = readInjectableWalletAddressBase58(input.walletId);
    if (trustedAddress) {
      const signMessage = adapterContext().signMessage ?? injectableSignMessageFn(input.walletId);
      if (signMessage) {
        return {
          ok: 1,
          identity: signingContextFromAddress({
            walletAddress: trustedAddress,
            source: "injectable_trusted_connect",
            signMessage,
          }),
          diagnostic,
        };
      }
    }
  }

  const fromAdapterListed = tryBuildFromContext("listed_adapter");
  if (fromAdapterListed) {
    return { ok: 1, identity: fromAdapterListed, diagnostic };
  }

  diagnostic.waitedForAdapter = Boolean(1); // pragma: allowlist secret
  const waited = await waitForWalletSigningContext({
    getPublicKey: () => adapterContext().publicKey,
    getSignMessage: () => adapterContext().signMessage ?? injectableSignMessageFn(input.walletId),
    maxWaitMs,
  });
  if (waited) {
    const address = coerceSolanaPublicKeyBase58(waited.publicKey);
    if (address) {
      return {
        ok: 1,
        identity: signingContextFromAddress({
          walletAddress: address,
          source: "adapter_wait",
          signMessage: waited.signMessage,
        }),
        diagnostic,
      };
    }
  }

  const allowConnect = input.allowAdapterConnect ?? !diagnostic.siteWalletAuthorized;
  if (allowConnect && input.connectAdapter) {
    diagnostic.adapterConnectAttempted = Boolean(1); // pragma: allowlist secret
    logSolanaSigningIdentityBoundary("adapter_connect", {
      walletId: input.walletId,
      phase: "invoke",
    });
    try {
      await input.connectAdapter();
    } catch (error) {
      const sanitized = sanitizeWalletError(error);
      logSolanaSigningIdentityBoundary("adapter_connect", {
        walletId: input.walletId,
        phase: "rejected",
        errorName: sanitized.errorName,
        errorMessage: sanitized.errorMessage,
      });
    }
    await waitForSolanaWalletPublicKey({
      getPublicKey: () => input.getReactPublicKey(),
      maxWaitMs,
    });
    const afterConnect = tryBuildFromContext("react_wallet_adapter");
    if (afterConnect) {
      return { ok: 1, identity: afterConnect, diagnostic };
    }
    const injectableAfter = readInjectableWalletAddressBase58(input.walletId);
    const signMessage = adapterContext().signMessage ?? injectableSignMessageFn(input.walletId);
    if (injectableAfter && signMessage) {
      return {
        ok: 1,
        identity: signingContextFromAddress({
          walletAddress: injectableAfter,
          source: "injectable_provider",
          signMessage,
        }),
        diagnostic,
      };
    }
  }

  if (!readInjectableWalletAddressBase58(input.walletId) && !adapterContext().publicKey) {
    logSolanaSigningIdentityBoundary("identity_failed", {
      walletId: input.walletId,
      reason: "no_wallet_address",
      ...formatSiteAuthForLog(snapshot),
      trustedConnectAttempted: diagnostic.trustedConnectAttempted,
      adapterConnectAttempted: diagnostic.adapterConnectAttempted,
      waitedForAdapter: diagnostic.waitedForAdapter,
    });
    return { ok: false, reason: "no_wallet_address", diagnostic };
  }
  logSolanaSigningIdentityBoundary("identity_failed", {
    walletId: input.walletId,
    reason: "no_sign_message",
    ...formatSiteAuthForLog(snapshot),
  });
  return { ok: false, reason: "no_sign_message", diagnostic };
}

export function describeSigningIdentityFailure(
  reason: "no_wallet_address" | "no_sign_message",
): string {
  if (reason === "no_sign_message") {
    return "This wallet does not support message signing. Try Phantom or Solflare.";
  }
  return "Abraxas could not read your wallet address. Unlock Phantom, refresh this page, then use Connect wallet once. If this persists, disconnect this site in Phantom (Settings → Connected Apps) and connect again.";
}