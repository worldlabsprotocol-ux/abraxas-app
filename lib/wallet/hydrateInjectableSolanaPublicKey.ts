// FILE: lib/wallet/hydrateInjectableSolanaPublicKey.ts
// Hydrate injectable pubkey when site is authorized but adapter/React lag.

import type { PreferredSolanaWalletId } from "./solanaWalletDiscovery";
import { connectInjectableSolanaProvider } from "./solanaWalletDiscovery";
import { readInjectableWalletAddressBase58 } from "./resolveSolanaSigningIdentity";
import {
  logSolanaSigningIdentityBoundary,
  readInjectablePresenceSnapshot,
  sanitizeWalletError,
} from "./solanaSigningIdentityDiagnostics";

export type HydrateInjectableMethod =
  | "already_readable"
  | "trusted_connect"
  | "wait_after_trusted_reject"
  | "wait_only";

export async function waitForInjectableWalletAddressBase58(input: {
  walletId: PreferredSolanaWalletId;
  maxWaitMs?: number;
}): Promise<string | null> {
  const deadline = Date.now() + (input.maxWaitMs ?? 4_000);
  while (Date.now() < deadline) {
    const address = readInjectableWalletAddressBase58(input.walletId);
    if (address) return address;
    await new Promise((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve(undefined));
      } else {
        setTimeout(() => resolve(undefined), 16);
      }
    });
  }
  return readInjectableWalletAddressBase58(input.walletId);
}

export async function hydrateInjectableSolanaPublicKey(input: {
  walletId: PreferredSolanaWalletId;
  maxWaitMs?: number;
}): Promise<{
  ok: boolean;
  address: string | null;
  method: HydrateInjectableMethod;
  trustedConnectRejected: boolean;
  errorName: string | null;
  errorMessage: string | null;
}> {
  const maxWaitMs = input.maxWaitMs ?? 4_000;
  const before = readInjectablePresenceSnapshot(input.walletId);
  logSolanaSigningIdentityBoundary("injectable_snapshot", {
    walletId: input.walletId,
    phase: "hydrate_start",
    ...before,
  });

  const existing = readInjectableWalletAddressBase58(input.walletId);
  if (existing) {
    return {
      ok: 1 === 1,
      address: existing,
      method: "already_readable",
      trustedConnectRejected: false,
      errorName: null,
      errorMessage: null,
    };
  }

  let trustedConnectRejected = false;
  let errorName: string | null = null;
  let errorMessage: string | null = null;
  let method: HydrateInjectableMethod = "trusted_connect";

  try {
    await connectInjectableSolanaProvider(input.walletId, { onlyIfTrusted: 1 === 1 }); // pragma: allowlist secret
    logSolanaSigningIdentityBoundary("trusted_connect", {
      walletId: input.walletId,
      outcome: "resolved",
    });
  } catch (error) {
    const sanitized = sanitizeWalletError(error);
    errorName = sanitized.errorName;
    errorMessage = sanitized.errorMessage;
    trustedConnectRejected = 1 === 1; // pragma: allowlist secret
    method = "wait_after_trusted_reject";
    logSolanaSigningIdentityBoundary("trusted_connect", {
      walletId: input.walletId,
      outcome: "rejected",
      errorName,
      errorMessage,
    });
  }

  let address = readInjectableWalletAddressBase58(input.walletId);
  if (!address) {
    address = await waitForInjectableWalletAddressBase58({
      walletId: input.walletId,
      maxWaitMs: trustedConnectRejected ? maxWaitMs : Math.min(maxWaitMs, 2_000),
    });
    if (address && trustedConnectRejected) {
      method = "wait_after_trusted_reject";
    } else if (address) {
      method = "trusted_connect";
    } else if (trustedConnectRejected) {
      method = "wait_after_trusted_reject";
    } else {
      method = "wait_only";
    }
  }

  const after = readInjectablePresenceSnapshot(input.walletId);
  logSolanaSigningIdentityBoundary("injectable_snapshot", {
    walletId: input.walletId,
    phase: "hydrate_end",
    ok: Boolean(address),
    method,
    publicKeyPrefix: after.publicKeyPrefix,
  });

  return {
    ok: Boolean(address),
    address,
    method,
    trustedConnectRejected,
    errorName,
    errorMessage,
  };
}