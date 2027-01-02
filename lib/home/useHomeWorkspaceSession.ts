"use client";
// FILE: lib/home/useHomeWorkspaceSession.ts

import { useCallback, useEffect, useRef, useState } from "react";

export type WorkspaceOverview = {
  native_account: {
    authenticated: boolean;
    account_id: string | null;
    partner_membership_count: number;
  };
  wallet_auth?: {
    authenticated: boolean;
    wallet_address: string | null;
    auth_mode: "ephemeral_wallet" | null;
  };
  partner_console: { authenticated: boolean; partner_id: string | null; environment: string | null };
};

export type NativeAuthMode = "ephemeral_wallet" | "native" | null;

export type WorkspaceSessionMode =
  | "loading"
  | "native_disabled"
  | "native_unavailable"
  | "needs_account"
  | "ephemeral_sandbox_ready"
  | "needs_workspace"
  | "has_workspace";

export function hasPersistentAccountSession(overview: WorkspaceOverview): boolean {
  return overview.native_account.authenticated && Boolean(overview.native_account.account_id);
}

export function resolveWorkspaceSessionMode(input: {
  nativeFlagEnabled: boolean | null;
  nativeOperational: boolean | null;
  authMode: NativeAuthMode;
  overview: WorkspaceOverview | null;
}): WorkspaceSessionMode {
  const { nativeFlagEnabled, nativeOperational, authMode, overview } = input;
  if (nativeFlagEnabled === null || nativeOperational === null || !overview) return "loading";
  if (!nativeFlagEnabled) return "native_disabled";
  if (!nativeOperational) return "native_unavailable";

  const accountReady = hasPersistentAccountSession(overview);
  const walletSignedIn = Boolean(overview.wallet_auth?.authenticated);

  if (!accountReady) {
    if (authMode === "ephemeral_wallet" && walletSignedIn) {
      return "ephemeral_sandbox_ready";
    }
    return "needs_account";
  }

  const hasWorkspace =
    overview.partner_console.authenticated ||
    Boolean(overview.partner_console.partner_id && overview.partner_console.environment === "sandbox") ||
    overview.native_account.partner_membership_count > 0;
  return hasWorkspace ? "has_workspace" : "needs_workspace";
}

export function useHomeWorkspaceSession() {
  const [snapshot, setSnapshot] = useState<Parameters<typeof resolveWorkspaceSessionMode>[0] | null>(null);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(true);
  const newestRequest = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++newestRequest.current;
    setSessionChecking(true);
    try {
      const [enabledRes, overviewRes] = await Promise.all([
        fetch("/api/auth/native/enabled", { credentials: "same-origin", cache: "no-store" }),
        fetch("/api/account/overview", { credentials: "include", cache: "no-store" }),
      ]);
      if (!enabledRes.ok || !overviewRes.ok) throw new Error("workspace_session_unavailable");
      const enabled = (await enabledRes.json()) as { enabled?: boolean; operational?: boolean; auth_mode?: string };
      const overview = (await overviewRes.json()) as WorkspaceOverview;
      if (typeof enabled.enabled !== "boolean" || !overview.native_account || !overview.partner_console) {
        throw new Error("invalid_workspace_session");
      }

      if (request !== newestRequest.current) return;
      setSnapshot({
        nativeFlagEnabled: enabled.enabled,
        nativeOperational: typeof enabled.operational === "boolean" ? enabled.operational : enabled.enabled,
        authMode: enabled.auth_mode === "ephemeral_wallet" ? "ephemeral_wallet" : "native",
        overview,
      });
      setSessionUnavailable(false);
    } catch {
      if (request !== newestRequest.current) return;
      setSnapshot(null);
      setSessionUnavailable(true);
    } finally {
      if (request === newestRequest.current) setSessionChecking(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => { newestRequest.current += 1; };
  }, [refresh]);

  useEffect(() => {
    const onSessionChange = () => void refresh();
    window.addEventListener("abraxas:native-account-session", onSessionChange);
    window.addEventListener("abraxas:wallet-session", onSessionChange);
    return () => {
      window.removeEventListener("abraxas:native-account-session", onSessionChange);
      window.removeEventListener("abraxas:wallet-session", onSessionChange);
    };
  }, [refresh]);

  const { authMode, nativeFlagEnabled, nativeOperational, overview } = snapshot ?? {
    authMode: null, nativeFlagEnabled: null, nativeOperational: null, overview: null,
  };
  const mode = sessionUnavailable ? "native_unavailable" : snapshot ? resolveWorkspaceSessionMode(snapshot) : "loading";

  const walletOnlyWithoutAccount =
    Boolean(overview?.wallet_auth?.authenticated) && !hasPersistentAccountSession(overview!);

  /** True when passkey workspace enrollment may run (operational gate). */
  const nativeEnabled = nativeOperational;

  return {
    authMode,
    nativeEnabled,
    nativeFlagEnabled,
    nativeOperational,
    overview,
    mode,
    walletOnlyWithoutAccount,
    sessionChecking,
    sessionUnavailable,
    refresh,
  };
}
