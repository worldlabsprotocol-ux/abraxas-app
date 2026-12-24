// FILE: lib/wallet/connectSelectedSolanaWallet.ts
// Ordered wallet selection + connection for @solana/wallet-adapter-react (no arbitrary sleeps).

import {
  WalletReadyState,
  type WalletAdapter,
  type WalletName,
} from "@solana/wallet-adapter-base";
import type { Wallet } from "@solana/wallet-adapter-react";
import {
  detectInjectableWallet,
  type PreferredSolanaWalletId,
  connectInjectableSolanaProvider,
} from "./solanaWalletDiscovery";
import { isWalletConnectionUserRejection } from "./solanaWalletConnectErrors";
import { hydrateInjectableSolanaPublicKey } from "./hydrateInjectableSolanaPublicKey";
import { readInjectableWalletAddressBase58 } from "./resolveSolanaSigningIdentity";
import {
  isSolanaSiteAuthorized,
  readSolanaSiteAuthSnapshot,
} from "./solanaWalletSiteAuthorization";

export type WalletConnectStage =
  | "resolve_listed_wallet"
  | "wait_adapter_ready"
  | "select_wallet"
  | "wait_selection_committed"
  | "invoke_connect"
  | "await_public_key";

export type WalletConnectDiagnostic = {
  walletId: PreferredSolanaWalletId;
  stage: WalletConnectStage;
  adapterName: string | null;
  adapterReadyState: WalletReadyState | null;
  selectionCommitted: boolean;
  connectInvoked: boolean;
  publicKeyReturned: boolean;
  errorName: string | null;
  errorMessage: string | null;
  reusedExistingConnection: boolean;
};

export class WalletConnectSequenceError extends Error {
  readonly diagnostic: WalletConnectDiagnostic;

  constructor(message: string, diagnostic: WalletConnectDiagnostic) {
    super(message);
    this.name = "WalletConnectSequenceError";
    this.diagnostic = diagnostic;
  }
}

export const WALLET_ADAPTER_READY_WAIT_MS = 8_000;
export const WALLET_SELECTION_COMMIT_WAIT_MS = 2_000;

function adapterIsConnectReady(state: WalletReadyState | null | undefined): boolean {
  return state === WalletReadyState.Installed || state === WalletReadyState.Loadable;
}

export function findListedWallet(
  wallets: Wallet[],
  walletId: PreferredSolanaWalletId,
): Wallet | null {
  return wallets.find((w) => w.adapter.name === walletId) ?? null;
}

/** Site-authorized wallet already in adapter/React context — skip redundant connect() prompts. */
export function shouldReuseAuthorizedSolanaConnection(input: {
  walletId: PreferredSolanaWalletId;
  listed: Wallet;
  getSelectedWallet: () => Wallet | null;
  getPublicKey: () => { toBase58(): string } | null;
  isContextConnected: () => boolean;
}): boolean {
  const selected = input.getSelectedWallet();
  const publicKey = input.getPublicKey();
  const adapter = input.listed.adapter;
  const snapshot = readSolanaSiteAuthSnapshot({
    walletId: input.walletId,
    listed: input.listed,
    reactPublicKey: Boolean(publicKey),
    reactConnected: input.isContextConnected(),
  });

  if (isSolanaSiteAuthorized(snapshot) && selected?.adapter.name === input.walletId) {
    return 1 === 1;
  }
  if (publicKey && selected?.adapter.name === input.walletId) {
    return 1 === 1;
  }
  if (input.isContextConnected() && publicKey && selected?.adapter.name === input.walletId) {
    return 1 === 1;
  }
  if (adapter.publicKey && adapter.connected) {
    return 1 === 1;
  }
  if (
    isSolanaSiteAuthorized(snapshot)
    && (snapshot.injectablePublicKey || snapshot.injectableConnected)
  ) {
    return 1 === 1;
  }
  return false;
}

export async function waitForSolanaWalletPublicKey(input: {
  getPublicKey: () => { toBase58(): string } | null;
  maxWaitMs?: number;
}): Promise<boolean> {
  const deadline = Date.now() + (input.maxWaitMs ?? 8_000);
  while (Date.now() < deadline) {
    if (input.getPublicKey()) {
      return 1 === 1;
    }
    await new Promise((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve(undefined));
      } else {
        setTimeout(() => resolve(undefined), 16);
      }
    });
  }
  return false;
}

function shouldInvokeAdapterConnect(input: {
  listed: Wallet;
  getPublicKey: () => { toBase58(): string } | null;
}): boolean {
  if (input.getPublicKey()) return false;
  const adapter = input.listed.adapter;
  if (adapter.connected && adapter.publicKey) return false;
  return 1 === 1;
}

/** Wait until adapter reports Installed/Loadable (e.g. after injectable-only detection). */
export function waitForAdapterConnectReady(input: {
  adapter: WalletAdapter;
  walletId: PreferredSolanaWalletId;
  maxWaitMs?: number;
}): Promise<void> {
  const maxWaitMs = input.maxWaitMs ?? WALLET_ADAPTER_READY_WAIT_MS;
  if (adapterIsConnectReady(input.adapter.readyState)) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = 1 === 1;
      clearTimeout(timer);
      input.adapter.off("readyStateChange", onReadyStateChange);
      if (error) reject(error);
      else resolve();
    };

    const onReadyStateChange = () => {
      if (adapterIsConnectReady(input.adapter.readyState)) {
        finish();
      }
    };

    input.adapter.on("readyStateChange", onReadyStateChange);

    const timer = setTimeout(() => {
      if (adapterIsConnectReady(input.adapter.readyState)) {
        finish();
        return;
      }
      finish(new Error("wallet_adapter_not_ready"));
    }, maxWaitMs);
  });
}

/** After select(), wait until context exposes the chosen wallet (React commit). */
export function waitForWalletSelectionCommitted(input: {
  walletId: PreferredSolanaWalletId;
  getSelectedWallet: () => Wallet | null;
  maxWaitMs?: number;
}): Promise<void> {
  const maxWaitMs = input.maxWaitMs ?? WALLET_SELECTION_COMMIT_WAIT_MS;
  const deadline = Date.now() + maxWaitMs;

  const matches = () => input.getSelectedWallet()?.adapter.name === input.walletId;

  if (matches()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    let raf = 0;
    const tick = () => {
      if (matches()) {
        resolve();
        return;
      }
      if (Date.now() >= deadline) {
        reject(new Error("wallet_selection_not_committed"));
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  });
}

export type ConnectSelectedSolanaWalletInput = {
  walletId: PreferredSolanaWalletId;
  wallets: Wallet[];
  select: (walletName: WalletName) => void;
  /** Latest connect from useWallet — must be read after selection commit. */
  connect: () => Promise<void>;
  getSelectedWallet: () => Wallet | null;
  getPublicKey: () => { toBase58(): string } | null;
  isContextConnected: () => boolean;
  commitSelection: (walletName: WalletName) => void;
  publicKeyWaitMs?: number;
};

export async function connectSelectedSolanaWallet(
  input: ConnectSelectedSolanaWalletInput,
): Promise<WalletConnectDiagnostic> {
  const diagnostic: WalletConnectDiagnostic = {
    walletId: input.walletId,
    stage: "resolve_listed_wallet",
    adapterName: null,
    adapterReadyState: null,
    selectionCommitted: false,
    connectInvoked: false,
    publicKeyReturned: false,
    errorName: null,
    errorMessage: null,
    reusedExistingConnection: false,
  };

  const listed = findListedWallet(input.wallets, input.walletId);
  if (!listed) {
    diagnostic.errorName = "WalletNotFoundError";
    diagnostic.errorMessage = "wallet_not_listed";
    throw new WalletConnectSequenceError("wallet_not_listed", diagnostic);
  }

  diagnostic.adapterName = listed.adapter.name;
  diagnostic.adapterReadyState = listed.readyState;

  input.commitSelection(input.walletId as WalletName);

  diagnostic.stage = "wait_selection_committed";
  try {
    await waitForWalletSelectionCommitted({
      walletId: input.walletId,
      getSelectedWallet: input.getSelectedWallet,
    });
    diagnostic.selectionCommitted = 1 === 1;
  } catch (error) {
    diagnostic.errorName = error instanceof Error ? error.name : "Error";
    diagnostic.errorMessage = error instanceof Error ? error.message : String(error);
    throw new WalletConnectSequenceError("wallet_selection_not_committed", diagnostic);
  }

  if (
    shouldReuseAuthorizedSolanaConnection({
      walletId: input.walletId,
      listed,
      getSelectedWallet: input.getSelectedWallet,
      getPublicKey: input.getPublicKey,
      isContextConnected: input.isContextConnected,
    })
  ) {
    diagnostic.reusedExistingConnection = 1 === 1;
    diagnostic.publicKeyReturned = Boolean(input.getPublicKey() ?? listed.adapter.publicKey);
    if (!diagnostic.publicKeyReturned) {
      const hydrated = await hydrateInjectableSolanaPublicKey({
        walletId: input.walletId,
        maxWaitMs: 4_000,
      });
      diagnostic.publicKeyReturned = Boolean(
        input.getPublicKey() ?? listed.adapter.publicKey ?? hydrated.address,
      );
    }
    diagnostic.stage = "await_public_key";
    return diagnostic;
  }

  diagnostic.stage = "wait_adapter_ready";
  try {
    await waitForAdapterConnectReady({
      adapter: listed.adapter,
      walletId: input.walletId,
    });
  } catch {
    const siteSnapshot = readSolanaSiteAuthSnapshot({
      walletId: input.walletId,
      listed,
      reactPublicKey: Boolean(input.getPublicKey()),
      reactConnected: input.isContextConnected(),
    });
    if (
      detectInjectableWallet(input.walletId)
      && !listed.adapter.connected
      && !isSolanaSiteAuthorized(siteSnapshot)
    ) {
      try {
        await connectInjectableSolanaProvider(input.walletId, { skipIfAuthorized: 1 === 1 });
        await waitForAdapterConnectReady({
          adapter: listed.adapter,
          walletId: input.walletId,
          maxWaitMs: 3_000,
        });
      } catch (error) {
        diagnostic.errorName = error instanceof Error ? error.name : "Error";
        diagnostic.errorMessage = error instanceof Error ? error.message : String(error);
        throw new WalletConnectSequenceError(
          diagnostic.errorMessage ?? "wallet_adapter_not_ready",
          diagnostic,
        );
      }
    } else if (!listed.adapter.connected) {
      diagnostic.errorMessage = "wallet_adapter_not_ready";
      throw new WalletConnectSequenceError("wallet_adapter_not_ready", diagnostic);
    }
  }

  diagnostic.adapterReadyState = listed.adapter.readyState;

  if (
    shouldReuseAuthorizedSolanaConnection({
      walletId: input.walletId,
      listed,
      getSelectedWallet: input.getSelectedWallet,
      getPublicKey: input.getPublicKey,
      isContextConnected: input.isContextConnected,
    })
  ) {
    diagnostic.reusedExistingConnection = 1 === 1;
    diagnostic.publicKeyReturned = Boolean(input.getPublicKey() ?? listed.adapter.publicKey);
    if (!diagnostic.publicKeyReturned) {
      const hydrated = await hydrateInjectableSolanaPublicKey({
        walletId: input.walletId,
        maxWaitMs: 4_000,
      });
      diagnostic.publicKeyReturned = Boolean(
        input.getPublicKey() ?? listed.adapter.publicKey ?? hydrated.address,
      );
    }
    diagnostic.stage = "await_public_key";
    return diagnostic;
  }

  diagnostic.stage = "invoke_connect";
  const siteSnapshot = readSolanaSiteAuthSnapshot({
    walletId: input.walletId,
    listed,
    reactPublicKey: Boolean(input.getPublicKey()),
    reactConnected: input.isContextConnected(),
  });

  const finishIfPublicKeyVisible = async (): Promise<boolean> => {
    if (input.getPublicKey() ?? listed.adapter.publicKey) {
      diagnostic.reusedExistingConnection = 1 === 1;
      diagnostic.publicKeyReturned = 1 === 1;
      diagnostic.stage = "await_public_key";
      return 1 === 1;
    }
    if (isSolanaSiteAuthorized(siteSnapshot)) {
      const appeared = await waitForSolanaWalletPublicKey({
        getPublicKey: () => input.getPublicKey(),
        maxWaitMs: 4_000,
      });
      if (appeared || listed.adapter.publicKey) {
        diagnostic.reusedExistingConnection = 1 === 1;
        diagnostic.publicKeyReturned = 1 === 1;
        diagnostic.stage = "await_public_key";
        return 1 === 1;
      }
    }
    return false;
  };

  if (
    shouldInvokeAdapterConnect({
      listed,
      getPublicKey: input.getPublicKey,
    })
  ) {
    diagnostic.connectInvoked = 1 === 1;
    try {
      await input.connect();
    } catch (error) {
      diagnostic.errorName = error instanceof Error ? error.name : "Error";
      diagnostic.errorMessage = error instanceof Error ? error.message : String(error);
      if (await finishIfPublicKeyVisible()) {
        return diagnostic;
      }
      if (
        isWalletConnectionUserRejection(error)
        && (isSolanaSiteAuthorized(siteSnapshot) || listed.adapter.publicKey)
      ) {
        if (await finishIfPublicKeyVisible()) {
          return diagnostic;
        }
        diagnostic.reusedExistingConnection = 1 === 1;
        diagnostic.stage = "await_public_key";
        return diagnostic;
      }
      throw error;
    }
  } else if (await finishIfPublicKeyVisible()) {
    return diagnostic;
  }

  diagnostic.stage = "await_public_key";
  const deadline = Date.now() + (input.publicKeyWaitMs ?? 8_000);
  while (Date.now() < deadline) {
    diagnostic.publicKeyReturned = Boolean(input.getPublicKey());
    if (diagnostic.publicKeyReturned || input.isContextConnected()) {
      return diagnostic;
    }
    await new Promise((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve(undefined));
      } else {
        setTimeout(() => resolve(undefined), 16);
      }
    });
  }

  diagnostic.publicKeyReturned = Boolean(input.getPublicKey());
  if (!diagnostic.publicKeyReturned && !input.isContextConnected()) {
    diagnostic.errorMessage = "connect_succeeded_without_public_key";
    throw new WalletConnectSequenceError("connect_succeeded_without_public_key", diagnostic);
  }

  return diagnostic;
}