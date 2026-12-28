"use client";
// FILE: components/nav/SolanaAccountSignInDialog.tsx

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useWallet } from "@solana/wallet-adapter-react";
import { type WalletName } from "@solana/wallet-adapter-base";
import { useSolanaWalletDiscovery, PREFERRED_SOLANA_WALLETS } from "@/lib/wallet/useSolanaWalletDiscovery";
import { WALLET_INSTALL_URLS } from "@/lib/wallet/solanaWalletDiscovery";
import { walletOfferMeta } from "@/lib/wallet/solanaWalletDiscovery";
import {
  waitForSolanaWalletAdapter,
  WalletDiscoveryTimeoutError,
} from "@/lib/wallet/waitForSolanaWalletAdapter";
import {
  connectSelectedSolanaWallet,
  findListedWallet,
  waitForSolanaWalletPublicKey,
  WalletConnectSequenceError,
} from "@/lib/wallet/connectSelectedSolanaWallet";
import {
  isSolanaSiteAuthorized,
  readSolanaSiteAuthSnapshot,
} from "@/lib/wallet/solanaWalletSiteAuthorization";
import {
  WALLET_CONNECT_USER_TIMEOUT_MS,
  logWalletConnectFailure,
} from "@/lib/nav/solanaSignInDialogState";
import type { PreferredSolanaWalletId } from "@/lib/wallet/solanaWalletDiscovery";
import {
  completeEphemeralWalletSignInWithChallenge,
  fetchEphemeralWalletSignInChallenge,
  type EphemeralWalletSignInChallenge,
} from "@/lib/auth/ephemeralWallet/clientSignIn";
import {
  completeSolanaAccountSignInWithChallenge,
  fetchSolanaAccountSignInChallenge,
} from "@/lib/auth/nativeAccount/clientSolanaAccountSignIn";
import { WalletSignInReviewCard } from "@/components/wallet/WalletAuthorizationReviewCard";
import {
  SOLANA_SIGN_IN_STEPS,
  activeSignInStepIndex,
  logSolanaSignInTransition,
  mapSignInFailure,
  mapWalletConnectFailure,
  signInErrorMentionsReviewSignIn,
  signInModalTitle,
  signInStatusMessage,
  type SolanaSignInPhase,
} from "@/lib/nav/solanaSignInDialogState";
import {
  computeReadyForSignInReview,
  computeShowFailureRetry,
  computeShowReviewSignInPrimary,
  computeShowWalletGrid,
} from "@/lib/nav/solanaSignInDialogChrome";
import {
  describeSigningIdentityFailure,
  readInjectableWalletAddressBase58,
  resolveAuthoritativeNativeSolanaSigningIdentity,
  type ResolvedSolanaSigningIdentity,
} from "@/lib/wallet/nativeSolanaSigningIdentity";
import { logSolanaSigningIdentityBoundary } from "@/lib/wallet/solanaSigningIdentityDiagnostics";
import {
  logNativeSignInMachineTransition,
  mapSignInPhaseToMachinePhase,
  resolveNativeConnectStrategy,
  shouldSkipAdapterConnectOnReview,
} from "@/lib/wallet/nativeSolanaSignInStateMachine";
import { AbraxasProcessingEmblem } from "@/components/brand/AbraxasProcessingEmblem";
import styles from "./SolanaAccountSignInDialog.module.css";

const FONT = "'Inter',system-ui,-apple-system,sans-serif";
const CONNECT_WALLET_DISCLAIMER =
  "Connect your wallet, review the sign-in request, then approve the message in your wallet.";

type SignInReviewChallenge = EphemeralWalletSignInChallenge;

function usesEphemeralWalletSignIn(enabledJson: {
  auth_mode?: string;
}): boolean {
  return enabledJson.auth_mode === "ephemeral_wallet";
}

function shortAddress(address: string): string {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

function walletAdapterIcon(
  wallets: ReturnType<typeof useWallet>["wallets"],
  walletId: PreferredSolanaWalletId,
): string | undefined {
  const icon = wallets.find((w) => w.adapter.name === walletId)?.adapter.icon;
  return icon && icon.length > 0 ? icon : undefined;
}

export function SolanaAccountSignInDialog({
  open,
  onClose,
  onSuccess,
  busy,
  setBusy,
  setError,
  persistentAccount = false,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  busy: boolean;
  setBusy: (v: boolean) => void;
  setError: (v: string | null) => void;
  persistentAccount?: boolean;
}) {
  const { publicKey, signMessage, connected, connecting, connect, select, wallet, wallets, disconnect } =
    useWallet();
  const { offers } = useSolanaWalletDiscovery(open);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const walletsRef = useRef(wallets);
  walletsRef.current = wallets;
  const walletRef = useRef(wallet);
  walletRef.current = wallet;
  const connectRef = useRef(connect);
  connectRef.current = connect;
  const publicKeyRef = useRef(publicKey);
  publicKeyRef.current = publicKey;
  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const signInAbortRef = useRef<AbortController | null>(null);
  const signAttemptGenerationRef = useRef(0);
  const signInFlightRef = useRef(false);
  const connectInFlightRef = useRef(false);
  const signingIdentityRef = useRef<ResolvedSolanaSigningIdentity | null>(null);
  const signMessageRef = useRef(signMessage);
  signMessageRef.current = signMessage;

  const [phase, setPhase] = useState<SolanaSignInPhase>("idle");
  const [resolvedWalletAddress, setResolvedWalletAddress] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedWalletName, setSelectedWalletName] = useState<string | null>(null);
  const [pendingSignInChallenge, setPendingSignInChallenge] = useState<SignInReviewChallenge | null>(null);
  const [signInUsesEphemeralFlow, setSignInUsesEphemeralFlow] = useState<boolean | null>(null);

  const walletConnected = connected && Boolean(publicKey);
  const resolvedWalletId = (wallet?.adapter.name ?? selectedWalletName) as PreferredSolanaWalletId | null;
  const listedWallet =
    resolvedWalletId && PREFERRED_SOLANA_WALLETS.includes(resolvedWalletId)
      ? findListedWallet(wallets, resolvedWalletId)
      : null;
  const siteAuthSnapshot = resolvedWalletId
    ? readSolanaSiteAuthSnapshot({
        walletId: resolvedWalletId,
        listed: listedWallet,
        reactPublicKey: Boolean(publicKey),
        reactConnected: connected,
      })
    : null;
  const siteWalletAuthorized = siteAuthSnapshot ? isSolanaSiteAuthorized(siteAuthSnapshot) : false;
  const readyForSignInReview = computeReadyForSignInReview({
    walletConnected,
    siteWalletAuthorized,
    localError,
    selectedWalletName,
  });
  const activeStep = activeSignInStepIndex({
    phase,
    walletConnected,
    signInReviewReady: Boolean(pendingSignInChallenge),
    siteWalletAuthorized,
  });
  const title = signInModalTitle({ phase, walletConnected, readyForSignInReview });
  const statusMessage = signInStatusMessage({
    phase,
    walletName: wallet?.adapter.name ?? selectedWalletName,
  });

  const resetDialog = useCallback(() => {
    setPhase("idle");
    setLocalError(null);
    setSelectedWalletName(null);
    setPendingSignInChallenge(null);
    setSignInUsesEphemeralFlow(null);
    signingIdentityRef.current = null;
    setResolvedWalletAddress(null);
  }, []);

  const abortPendingSignIn = useCallback(() => {
    signInAbortRef.current?.abort();
    signInAbortRef.current = null;
  }, []);

  const invalidateSignAttempt = useCallback(() => {
    signAttemptGenerationRef.current += 1;
    abortPendingSignIn();
  }, [abortPendingSignIn]);

  useEffect(() => {
    if (!open) {
      abortPendingSignIn();
      signAttemptGenerationRef.current += 1;
      signInFlightRef.current = false;
      setBusy(false);
      resetDialog();
      return;
    }
    const focusTarget =
      primaryRef.current
      ?? panelRef.current?.querySelector<HTMLElement>('button[aria-label^="Connect with"]');
    focusTarget?.focus();
  }, [open, resetDialog, walletConnected, abortPendingSignIn, setBusy]);

  useEffect(() => {
    if (!open || busy) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const scrollY = window.scrollY;
    const previous = { overflow: body.style.overflow, position: body.style.position, top: body.style.top, width: body.style.width };
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    return () => {
      body.style.overflow = previous.overflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      window.scrollTo(0, scrollY);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (readyForSignInReview && phase === "idle") {
      setPhase("connected");
      logSolanaSignInTransition("connected", {
        reason: walletConnected ? "react_wallet_context" : "site_extension_authorized",
        walletId: resolvedWalletId,
      });
    }
    if (!readyForSignInReview && (phase === "connected" || phase === "success")) {
      setPhase("idle");
      setPendingSignInChallenge(null);
    }
  }, [open, readyForSignInReview, walletConnected, phase, resolvedWalletId]);

  useEffect(() => {
    if (!open || process.env.NODE_ENV !== "development") return;
    logSolanaSignInTransition(phase, {
      reason: "runtime_snapshot",
      walletId: resolvedWalletId,
      reactConnected: connected,
      reactPublicKey: Boolean(publicKey),
      adapterConnected: siteAuthSnapshot?.adapterConnected ?? null,
      adapterPublicKey: siteAuthSnapshot?.adapterPublicKey ?? null,
      injectableConnected: siteAuthSnapshot?.injectableConnected ?? null,
      injectablePublicKey: siteAuthSnapshot?.injectablePublicKey ?? null,
      siteWalletAuthorized,
      readyForSignInReview,
      connecting,
      connectInFlight: connectInFlightRef.current,
      selectedWalletName,
    });
  }, [
    open,
    phase,
    resolvedWalletId,
    connected,
    publicKey,
    siteAuthSnapshot,
    siteWalletAuthorized,
    readyForSignInReview,
    connecting,
    selectedWalletName,
  ]);

  const ensureSigningIdentity = useCallback(
    async (options?: { allowAdapterConnect?: boolean }) => {
      const walletId = (
        resolvedWalletId && PREFERRED_SOLANA_WALLETS.includes(resolvedWalletId)
          ? resolvedWalletId
          : "Phantom"
      ) as PreferredSolanaWalletId;
      const listed =
        findListedWallet(walletsRef.current, walletId)
        ?? (walletId === "Phantom" ? findListedWallet(walletsRef.current, "Phantom") : null);
      const siteAuth = readSolanaSiteAuthSnapshot({
        walletId,
        listed,
        reactPublicKey: Boolean(publicKeyRef.current),
        reactConnected: connectedRef.current,
      });
      const siteAuthorized = isSolanaSiteAuthorized(siteAuth);
      const resolved = await resolveAuthoritativeNativeSolanaSigningIdentity({
        walletId,
        listed,
        wallets: walletsRef.current,
        wallet: walletRef.current,
        getReactPublicKey: () => publicKeyRef.current,
        getReactSignMessage: () => signMessageRef.current,
        getReactConnected: () => connectedRef.current,
        connectAdapter: () => connectRef.current(),
        allowAdapterConnect: options?.allowAdapterConnect ?? !siteAuthorized,
      });
      if (resolved.ok) {
        signingIdentityRef.current = resolved.identity;
        setResolvedWalletAddress(resolved.identity.walletAddress);
        logSolanaSigningIdentityBoundary("identity_resolved", {
          walletId,
          identitySource: resolved.identity.source,
          addressPrefix: `${resolved.identity.walletAddress.slice(0, 4)}…`,
          siteWalletAuthorized: siteAuthorized,
          reactHadPublicKey: resolved.diagnostic.reactHadPublicKey,
          injectableHadPublicKey: resolved.diagnostic.injectableHadPublicKey,
          trustedConnectAttempted: resolved.diagnostic.trustedConnectAttempted,
          adapterConnectAttempted: resolved.diagnostic.adapterConnectAttempted,
          waitedForAdapter: resolved.diagnostic.waitedForAdapter,
        });
        logSolanaSignInTransition("connected", {
          reason: "signing_identity_resolved",
          walletId,
          identitySource: resolved.identity.source,
          siteWalletAuthorized: siteAuthorized,
          reactHadPublicKey: resolved.diagnostic.reactHadPublicKey,
          injectableHadPublicKey: resolved.diagnostic.injectableHadPublicKey,
          trustedConnectAttempted: resolved.diagnostic.trustedConnectAttempted,
          adapterConnectAttempted: resolved.diagnostic.adapterConnectAttempted,
        });
      }
      return resolved;
    },
    [resolvedWalletId],
  );

  const prepareSignInReview = useCallback(async () => {
    if (
      shouldSkipAdapterConnectOnReview({
        siteWalletAuthorized,
        connectInFlight: connectInFlightRef.current,
        adapterConnecting: connecting,
      })
    ) {
      logNativeSignInMachineTransition(
        mapSignInPhaseToMachinePhase(phase, { hasSigningPublicKey: Boolean(publicKeyRef.current) }),
        "public_key_available",
        "review_without_adapter_connect",
      );
    }
    setBusy(!!document);
    setLocalError(null);
    setError(null);
    const identityResult = await ensureSigningIdentity({ allowAdapterConnect: false });
    if (!identityResult.ok) {
      const msg = describeSigningIdentityFailure(identityResult.reason);
      setLocalError(msg);
      setError(msg);
      setBusy(false);
      return;
    }
    const walletAddress = identityResult.identity.walletAddress;
    logSolanaSignInTransition("connected", {
      reason: "prepare_sign_in_review",
      walletId: resolvedWalletId,
      identitySource: identityResult.identity.source,
    });
    try {
      const enabledJson = persistentAccount ? null : (await (
        await fetch("/api/auth/native/enabled", { credentials: "same-origin" })
      ).json()) as { auth_mode?: string; enabled?: boolean; solana_operational?: boolean };
      const ephemeral = enabledJson !== null && usesEphemeralWalletSignIn(enabledJson);
      // An explicit persistent action uses the existing native challenge route, which enforces runtime readiness.
      const nativeSolana = persistentAccount || (!ephemeral && Boolean(enabledJson?.enabled && enabledJson.solana_operational));
      if (!ephemeral && !nativeSolana) {
        const msg = "Account sign-in is not available in this environment right now.";
        setLocalError(msg);
        setError(msg);
        return;
      }
      setSignInUsesEphemeralFlow(ephemeral);
      logSolanaSigningIdentityBoundary("challenge_fetch", {
        walletId: resolvedWalletId,
        phase: "request",
        ephemeral,
        addressPrefix: `${walletAddress.slice(0, 4)}…`,
      });
      const fetched = ephemeral
        ? await fetchEphemeralWalletSignInChallenge({
            walletAddress,
          })
        : await fetchSolanaAccountSignInChallenge({
            walletAddress,
          });
      logSolanaSigningIdentityBoundary("challenge_fetch", {
        walletId: resolvedWalletId,
        phase: "response",
        ok: fetched.ok,
        code: fetched.ok ? null : (fetched.code ?? null),
      });
      if (!fetched.ok) {
        const msg = fetched.message ?? mapSignInFailure({ reason: "failed", code: fetched.code });
        setLocalError(msg);
        setError(msg);
        return;
      }
      setPendingSignInChallenge(fetched.challenge);
    } finally {
      setBusy(false);
    }
  }, [
    resolvedWalletId,
    setBusy,
    setError,
    ensureSigningIdentity,
    siteWalletAuthorized,
    connecting,
    phase,
    persistentAccount,
  ]);

  const connectWallet = useCallback(
    async (walletName: PreferredSolanaWalletId) => {
      if (connectInFlightRef.current || connecting) return;
      const listed = findListedWallet(walletsRef.current, walletName);
      const connectSiteSnapshot = readSolanaSiteAuthSnapshot({
        walletId: walletName,
        listed,
        reactPublicKey: Boolean(publicKeyRef.current),
        reactConnected: connectedRef.current,
      });
      const connectSiteAuthorized = isSolanaSiteAuthorized(connectSiteSnapshot);
      const injectableAddress = readInjectableWalletAddressBase58(walletName);
      const strategy = resolveNativeConnectStrategy({
        siteWalletAuthorized: connectSiteAuthorized,
        hasInjectableAddress: Boolean(injectableAddress),
        hasReactOrAdapterPublicKey: Boolean(publicKeyRef.current),
        connectInFlight: connectInFlightRef.current,
      });
      if (strategy === "none") return;
      const preConnectSnapshot = listed
        ? readSolanaSiteAuthSnapshot({
            walletId: walletName,
            listed,
            reactPublicKey: Boolean(publicKeyRef.current),
            reactConnected: connectedRef.current,
          })
        : null;
      if (
        publicKeyRef.current
        && walletRef.current?.adapter.name === walletName
      ) {
        setPhase("connected");
        setLocalError(null);
        setError(null);
        return;
      }
      if (preConnectSnapshot && isSolanaSiteAuthorized(preConnectSnapshot)) {
        setSelectedWalletName(walletName);
        const registeredWalletName = listed?.adapter.name ?? null;
        if (registeredWalletName) {
          flushSync(() => {
            select(registeredWalletName);
          });
        }
        logSolanaSignInTransition("connected", {
          reason: "skip_redundant_connect_site_authorized",
          walletId: walletName,
        });
        setPhase("connected");
        setLocalError(null);
        setError(null);
        void ensureSigningIdentity({ allowAdapterConnect: false });
        return;
      }
      setLocalError(null);
      setError(null);
      setSelectedWalletName(walletName);
      setPhase("connecting");
      connectInFlightRef.current = 1 === 1;
      setBusy(!!document);
      try {
        try {
          await waitForSolanaWalletAdapter({
            walletId: walletName,
            getReadyState: () =>
              walletsRef.current.find((w) => w.adapter.name === walletName)?.readyState,
          });
        } catch (error) {
          if (error instanceof WalletDiscoveryTimeoutError) {
            throw error;
          }
          const offer = offers[walletName];
          if (offer?.status !== "available") {
            throw new Error("wallet_not_detected");
          }
        }
        const diagnostic = await Promise.race([
          connectSelectedSolanaWallet({
            walletId: walletName,
            wallets: walletsRef.current,
            select,
            connect: () => connectRef.current(),
            getSelectedWallet: () => walletRef.current,
            getPublicKey: () => publicKeyRef.current,
            isContextConnected: () => connectedRef.current,
            commitSelection: (name) => {
              flushSync(() => {
                select(name);
              });
            },
          }),
          new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error("wallet_connect_timeout")), WALLET_CONNECT_USER_TIMEOUT_MS);
          }),
        ]);
        logSolanaSignInTransition("connected", {
          reason: "connect_sequence_complete",
          walletId: walletName,
          reusedExistingConnection: Boolean(diagnostic.reusedExistingConnection),
          connectInvoked: Boolean(diagnostic.connectInvoked),
          publicKeyReturned: Boolean(diagnostic.publicKeyReturned),
        });
        setPhase("connected");
        setLocalError(null);
        setError(null);
      } catch (error) {
        if (error instanceof Error && error.message === "wallet_not_detected") {
          setPhase("failure");
          const msg = `${walletName} was not detected. Install the extension or choose another wallet.`;
          setLocalError(msg);
          setError(msg);
          return;
        }
        if (publicKeyRef.current && walletRef.current?.adapter.name === walletName) {
          setPhase("connected");
          setLocalError(null);
          setError(null);
          return;
        }
        const diagnostic =
          error instanceof WalletConnectSequenceError ? error.diagnostic : undefined;
        const listedAfter = findListedWallet(walletsRef.current, walletName);
        const siteSnapshot = listedAfter
          ? readSolanaSiteAuthSnapshot({
              walletId: walletName,
              listed: listedAfter,
              reactPublicKey: Boolean(publicKeyRef.current),
              reactConnected: connectedRef.current,
            })
          : null;
        const siteAuthorized = siteSnapshot ? isSolanaSiteAuthorized(siteSnapshot) : false;
        if (
          diagnostic?.reusedExistingConnection
          || diagnostic?.publicKeyReturned
          || siteAuthorized
        ) {
          logSolanaSignInTransition("connected", {
            reason: "recover_after_connect_error",
            walletId: walletName,
            siteAuthorized,
          });
          setPhase("connected");
          setLocalError(null);
          setError(null);
          return;
        }
        logWalletConnectFailure(error, {
          walletId: walletName,
          stage: diagnostic?.stage,
          adapterReadyState: diagnostic?.adapterReadyState ?? null,
          selectionCommitted: diagnostic?.selectionCommitted,
          connectInvoked: diagnostic?.connectInvoked,
        });
        const msg = mapWalletConnectFailure(error, walletName, {
          walletId: walletName,
          stage: diagnostic?.stage,
          adapterReadyState: diagnostic?.adapterReadyState ?? null,
          selectionCommitted: diagnostic?.selectionCommitted,
          connectInvoked: diagnostic?.connectInvoked,
        });
        if (siteAuthorized || signInErrorMentionsReviewSignIn(msg)) {
          logSolanaSignInTransition("connected", {
            reason: "review_recovery_after_failure_copy",
            walletId: walletName,
            siteAuthorized,
          });
          setPhase("connected");
          if (siteAuthorized) {
            setLocalError(null);
            setError(null);
            void ensureSigningIdentity({ allowAdapterConnect: false });
          }
        } else {
          setPhase("failure");
        }
        setLocalError(msg);
        setError(msg);
      } finally {
        connectInFlightRef.current = false;
        setBusy(false);
      }
    },
    [connect, connecting, select, setBusy, setError, wallets, offers, ensureSigningIdentity],
  );

  const runSign = useCallback(async () => {
    if (signInFlightRef.current) return;
    let identity = signingIdentityRef.current;
    if (!identity) {
      const resolved = await ensureSigningIdentity({ allowAdapterConnect: false });
      if (!resolved.ok) {
        const msg = describeSigningIdentityFailure(resolved.reason);
        setLocalError(msg);
        setError(msg);
        setPhase("failure");
        return;
      }
      identity = resolved.identity;
    }
    const { walletAddress, signMessage: signMessageFn } = identity;

    abortPendingSignIn();
    const controller = new AbortController();
    signInAbortRef.current = controller;
    const generation = signAttemptGenerationRef.current;
    signInFlightRef.current = true;

    setBusy(true);
    setLocalError(null);
    setError(null);
    setPhase("signing");

    try {
      const useEphemeral = !persistentAccount && (
        signInUsesEphemeralFlow
        ?? usesEphemeralWalletSignIn(
          (await (
            await fetch("/api/auth/native/enabled", { credentials: "same-origin" })
          ).json()) as { auth_mode?: string },
        ));

      setPhase("signing");
      const result = useEphemeral
        ? await (async () => {
            let challenge = pendingSignInChallenge;
            if (!challenge) {
              const fetched = await fetchEphemeralWalletSignInChallenge({
                walletAddress,
                signal: controller.signal,
              });
              if (!fetched.ok) {
                return {
                  ok: false as const,
                  reason: "failed" as const,
                  code: fetched.code,
                  message: fetched.message,
                };
              }
              challenge = fetched.challenge;
              setPendingSignInChallenge(challenge);
            }
            return completeEphemeralWalletSignInWithChallenge({
              challenge,
              walletAddress,
              signMessage: signMessageFn,
              signal: controller.signal,
              isStale: () => generation !== signAttemptGenerationRef.current,
            });
          })()
        : await (async () => {
            let challenge = pendingSignInChallenge;
            if (!challenge) {
              const fetched = await fetchSolanaAccountSignInChallenge({
                walletAddress,
                signal: controller.signal,
              });
              if (!fetched.ok) {
                return {
                  ok: false as const,
                  reason: "failed" as const,
                  code: fetched.code,
                  message: fetched.message,
                };
              }
              challenge = fetched.challenge;
              setPendingSignInChallenge(challenge);
            }
            return completeSolanaAccountSignInWithChallenge({
              challenge,
              walletAddress,
              signMessage: signMessageFn,
              signal: controller.signal,
              isStale: () => generation !== signAttemptGenerationRef.current,
            });
          })();

      if (generation !== signAttemptGenerationRef.current) {
        return;
      }

      if (!result.ok) {
        if (result.reason === "cancelled") {
          if (controller.signal.aborted || generation !== signAttemptGenerationRef.current) {
            setPhase("connected");
            return;
          }
          const msg = mapSignInFailure({
            reason: "cancelled",
            signFailureCode: "signFailureCode" in result ? result.signFailureCode : undefined,
          });
          setLocalError(msg);
          setError(msg);
          setPhase("connected");
          return;
        }
        const msg = mapSignInFailure({
          reason: "failed",
          code: "code" in result ? result.code : undefined,
          message: "message" in result ? result.message : undefined,
          signFailureCode: "signFailureCode" in result ? result.signFailureCode : undefined,
          signFailureDetail: "signFailureDetail" in result ? result.signFailureDetail : undefined,
        });
        setLocalError(msg);
        setError(msg);
        setPhase("failure");
        return;
      }

      setPhase("verifying");
      await new Promise((r) => setTimeout(r, 350));
      setPhase("success");
      await new Promise((r) => setTimeout(r, 500));
      onSuccess();
      onClose();
    } finally {
      if (signInAbortRef.current === controller) {
        signInAbortRef.current = null;
      }
      signInFlightRef.current = false;
      setBusy(false);
    }
  }, [
    setBusy,
    setError,
    onSuccess,
    onClose,
    abortPendingSignIn,
    pendingSignInChallenge,
    signInUsesEphemeralFlow,
    persistentAccount,
    ensureSigningIdentity,
  ]);

  const handleDialogCancel = useCallback(() => {
    if (phase === "signing") {
      invalidateSignAttempt();
      setBusy(false);
      setLocalError(null);
      setError(null);
      setPhase("connected");
      return;
    }
    onClose();
  }, [invalidateSignAttempt, onClose, phase, setBusy, setError]);

  const handleRetry = useCallback(() => {
    setLocalError(null);
    setError(null);
    setPendingSignInChallenge(null);
    if (readyForSignInReview) {
      setPhase("connected");
      void ensureSigningIdentity({ allowAdapterConnect: false });
      return;
    }
    setPhase(walletConnected ? "connected" : "idle");
  }, [readyForSignInReview, setError, ensureSigningIdentity, walletConnected]);

  const handleChooseAnother = useCallback(async () => {
    setLocalError(null);
    setError(null);
    try {
      await disconnect();
    } catch {
      /* ignore */
    }
    setPhase("idle");
    setSelectedWalletName(null);
  }, [disconnect, setError]);

  const compactChrome =
    readyForSignInReview || Boolean(pendingSignInChallenge) || phase === "signing" || phase === "verifying";

  if (!open || typeof document === "undefined") return null;

  const showWalletGrid = computeShowWalletGrid({ readyForSignInReview, phase });
  const showReviewPrimary = computeShowReviewSignInPrimary({
    readyForSignInReview,
    pendingSignInChallenge: Boolean(pendingSignInChallenge),
    phase,
  });
  const showSignPrimary =
    pendingSignInChallenge
    && (phase === "connected" || phase === "failure" || phase === "signing" || phase === "verifying");
  const showFailureRetry = computeShowFailureRetry({ phase, showReviewPrimary });
  const pending = phase === "connecting" || phase === "verifying" || busy;
  const signInPending = phase === "signing";

  return createPortal(
    <div
      className={styles.backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby="sol-account-signin-title"
      aria-describedby="sol-account-signin-desc"
      data-testid="sol-account-signin-dialog"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) onClose();
      }}
    >
      <div className={`${styles.panel} ${compactChrome ? styles.panelCompact : ""}`} ref={panelRef}>
        <div className={styles.panelScroll}>
        {!compactChrome ? (
        <div className={styles.hero}>
          <AbraxasProcessingEmblem size={64} pulse={pending} className={styles.heroEmblem} />
        </div>
        ) : null}

        <div className={styles.steps} aria-label="Sign-in progress">
          {SOLANA_SIGN_IN_STEPS.map((step, index) => {
            const done = index < activeStep;
            const active = index === activeStep;
            return (
              <div
                key={step.id}
                className={`${styles.step} ${active ? styles.stepActive : ""} ${done ? styles.stepDone : ""}`}
              >
                <div className={styles.stepDot} />
                {step.label}
              </div>
            );
          })}
        </div>

        <h2 id="sol-account-signin-title" className={styles.modalTitle}>
          {title}
        </h2>

        {!showWalletGrid ? (
          <p id="sol-account-signin-desc" className="sr-only">
            Review and sign the message in your wallet to finish sign in.
          </p>
        ) : null}

        {statusMessage ? (
          <div
            className={`${styles.statusRow} ${pending ? styles.statusRowPending : ""}`}
            role="status"
            aria-live="polite"
          >
            {pending ? <span className={styles.spinner} aria-hidden /> : null}
            <span>{statusMessage}</span>
          </div>
        ) : null}

        {phase === "success" ? (
          <div className={styles.successBox} role="status">
            Wallet confirmed. Entering Abraxas…
          </div>
        ) : null}

        {localError ? (
          <div className={styles.errorBox} role="alert">
            {localError}
          </div>
        ) : null}

        {readyForSignInReview ? (
          <div className={styles.walletConnectedChip} role="status">
            <span>{walletConnected ? "Connected" : "Wallet detected"}</span>
            <strong>{wallet?.adapter.name ?? selectedWalletName ?? "Wallet"}</strong>
            {publicKey || resolvedWalletAddress ? (
              <code>{shortAddress(publicKey?.toBase58() ?? resolvedWalletAddress ?? "")}</code>
            ) : null}
          </div>
        ) : null}

        {pendingSignInChallenge ? (
          <div className={styles.reviewCardSlot}>
            <WalletSignInReviewCard display={pendingSignInChallenge.display} />
          </div>
        ) : null}

        {showWalletGrid ? (
          <>
            <div className={styles.walletConnectStack} role="group" aria-label="Choose a Solana wallet">
              {(() => {
                const walletId: PreferredSolanaWalletId = "Phantom";
                const isSelected = selectedWalletName === walletId;
                const offer = offers[walletId];
                const meta = walletOfferMeta(offer?.status ?? "discovering");
                const installUrl = WALLET_INSTALL_URLS[walletId];
                const icon = walletAdapterIcon(wallets, walletId);
                const opening = connecting && isSelected;
                const detecting = offer?.status === "discovering";

                if (meta.showInstall) {
                  return (
                    <a
                      className={styles.walletHeroBtn}
                      href={installUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {icon ? <img src={icon} alt="" className={styles.walletBtnIcon} aria-hidden /> : null}
                      Install Phantom
                    </a>
                  );
                }

                return (
                  <button
                    ref={primaryRef}
                    type="button"
                    className={styles.walletHeroBtn}
                    disabled={pending || connecting || detecting}
                    aria-label={`Connect with ${walletId}`}
                    onClick={() => void connectWallet(walletId)}
                  >
                    {icon ? <img src={icon} alt="" className={styles.walletBtnIcon} aria-hidden /> : null}
                    {opening ? "Opening…" : detecting ? "Detecting…" : walletId}
                  </button>
                );
              })()}

              {(() => {
                const walletId: PreferredSolanaWalletId = "Solflare";
                if (!PREFERRED_SOLANA_WALLETS.includes(walletId)) return null;
                const offer = offers[walletId];
                const meta = walletOfferMeta(offer?.status ?? "discovering");
                const installUrl = WALLET_INSTALL_URLS[walletId];
                const icon = walletAdapterIcon(wallets, walletId);
                const isSelected = selectedWalletName === walletId;
                const opening = connecting && isSelected;
                const detecting = offer?.status === "discovering";
                const adapterListed = wallets.some((w) => w.adapter.name === walletId);
                const supported =
                  meta.showInstall
                  || offer?.status === "available"
                  || offer?.status === "discovering"
                  || adapterListed;
                if (!supported) return null;

                if (meta.showInstall) {
                  return (
                    <a
                      className={styles.walletSecondaryLink}
                      href={installUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Install Solflare
                    </a>
                  );
                }

                return (
                  <button
                    type="button"
                    className={styles.walletSecondaryBtn}
                    disabled={pending || connecting || detecting}
                    aria-label={`Connect with ${walletId}`}
                    onClick={() => void connectWallet(walletId)}
                  >
                    {icon ? <img src={icon} alt="" className={styles.walletBtnIcon} aria-hidden /> : null}
                    {opening ? "Opening…" : detecting ? "Detecting…" : walletId}
                  </button>
                );
              })()}
            </div>
            <p id="sol-account-signin-desc" className={styles.connectDisclaimer}>
              {CONNECT_WALLET_DISCLAIMER}
            </p>
          </>
        ) : null}

        {readyForSignInReview && phase === "connected" && !localError ? (
          <p className={styles.signInFootnote}>
            Review the request, then approve it in your wallet.
          </p>
        ) : null}
        </div>

        <div className={styles.panelFooter}>
        <div className={styles.actions}>
          {showReviewPrimary ? (
            <button
              ref={primaryRef}
              type="button"
              className={styles.primaryBtn}
              disabled={pending}
              onClick={() => void prepareSignInReview()}
            >
              Review sign-in request
            </button>
          ) : null}
          {showSignPrimary ? (
            <button
              ref={primaryRef}
              type="button"
              className={styles.primaryBtn}
              disabled={pending || signInPending}
              onClick={() => void runSign()}
            >
              {signInPending || phase === "verifying" ? "Waiting for wallet approval" : `Sign in ${wallet?.adapter.name ?? "wallet"}`}
            </button>
          ) : null}

          {showFailureRetry ? (
            <>
              <button type="button" className={styles.primaryBtn} disabled={pending} onClick={handleRetry}>
                Try again
              </button>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={pending}
                onClick={() => void handleChooseAnother()}
              >
                Choose another wallet
              </button>
            </>
          ) : null}
          {phase === "failure" && showReviewPrimary ? (
            <button type="button" className={styles.secondaryBtn} disabled={pending} onClick={handleRetry}>
              Sync wallet
            </button>
          ) : null}

          <button
            type="button"
            className={styles.secondaryBtn}
            disabled={phase === "verifying"}
            onClick={handleDialogCancel}
          >
            {signInPending ? "Cancel" : "Cancel"}
          </button>
          {signInPending ? (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => {
                invalidateSignAttempt();
                signInFlightRef.current = false;
                setBusy(false);
                setLocalError(null);
                setError(null);
                setPendingSignInChallenge(null);
                setPhase("connected");
              }}
            >
              Try again
            </button>
          ) : null}
        </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

