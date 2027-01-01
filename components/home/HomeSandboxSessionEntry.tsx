"use client";
// FILE: components/home/HomeSandboxSessionEntry.tsx

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type MouseEventHandler } from "react";
import { HomeBuilderDiscovery } from "@/components/home/HomeBuilderDiscovery";
import { HomeBuilderEntryIntro } from "@/components/home/HomeBuilderEntryIntro";
import { isHomeBuilderDiscoveryComplete } from "@/lib/home/homeBuilderDiscovery";
import dynamic from "next/dynamic";
import { Btn } from "@/components/redesign/ui";
import { NativeAccountSolanaPanel } from "@/components/account/NativeAccountSolanaPanel";
import { BuilderActiveTask } from "@/components/developers/BuilderActiveTask";
import { HomeSandboxAccountAuth } from "@/components/home/HomeSandboxAccountAuth";
import { HomeInlineSandboxWorkspace } from "@/components/home/HomeInlineSandboxWorkspace";
import {
  HOMEPAGE_CTA_OPEN_WORKSPACE,
  HOMEPAGE_CTA_SET_UP_WORKSPACE,
  HOMEPAGE_CTA_START_BUILDING,
  HOMEPAGE_WORKSPACE_DEMO_LINK,
  HOMEPAGE_WORKSPACE_STUDIO_CTA,
  HOMEPAGE_WORKSPACE_UNAVAILABLE_LEAD,
} from "@/lib/home/homepagePlainCopy";
import { readSandboxKeyHandoff, SandboxOneTimeKeyHandoff, type SandboxKeyHandoff } from "@/components/account/SandboxOneTimeKeyHandoff";
import { mapSandboxEnrollError } from "@/lib/home/mapSandboxEnrollError";
import {
  SANDBOX_WORKSPACE_STEP_LEAD,
} from "@/lib/home/sandboxOnboardingCopy";
import { hasPersistentAccountSession, useHomeWorkspaceSession } from "@/lib/home/useHomeWorkspaceSession";
import { PUBLIC_NAV_EXPLORE_HREF } from "@/lib/nav/publicNavConnectBehavior";
import { HOMEPAGE_BUILDER_DISCOVERY_OPTIONAL_SUMMARY } from "@/lib/home/homepageBuilderEntryCopy";
import {
  activateHomepageStartBuilding,
  isHomepageStartBuildingHash,
  primeHomepageBuilderEntryIfNeeded,
} from "@/lib/home/homepageStartBuilding";
import { focusHomepageBuilderWorkspace } from "@/lib/home/homepageWorkspaceFocus";
import { useSandboxExecutionReady } from "@/lib/home/useSandboxExecutionReady";

const HomeBeginnerIntegrationStudio = dynamic(
  () => import("@/app/developers/integration-studio/IntegrationStudioClient").then((module) => module.IntegrationStudioClient),
  { ssr: false, loading: () => <BuilderActiveTask taskKey="open-builder" title="Opening your test app" state="pending" /> },
);

export function HomeSandboxSessionEntry() {
  const { authMode, mode, overview, walletOnlyWithoutAccount, sessionChecking, sessionUnavailable, refresh } = useHomeWorkspaceSession();
  const enrolling = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyHandoff, setKeyHandoff] = useState<SandboxKeyHandoff | null>(null);
  const discardOneTimeKey = useCallback(() => setKeyHandoff({ kind: "missing" }), []);
  const [discoveryComplete, setDiscoveryComplete] = useState(false);
  const { loading: executionProbeLoading, ready: executionReady, retry: retryExecutionReadiness } = useSandboxExecutionReady();
  /** Fail closed while readiness is unknown or persistence is not ready (Jeff: no signature path when deps fail). */
  const sandboxExecutionBlocked = executionProbeLoading || !executionReady;
  const canOpenInlineWorkspace = mode === "has_workspace" && overview?.partner_console.authenticated && !sandboxExecutionBlocked;

  useEffect(() => {
    setDiscoveryComplete(isHomeBuilderDiscoveryComplete());
    const onIntent = () => setDiscoveryComplete(isHomeBuilderDiscoveryComplete());
    window.addEventListener("abraxas:home-builder-intent", onIntent);
    return () => window.removeEventListener("abraxas:home-builder-intent", onIntent);
  }, []);

  useEffect(() => {
    const onFocus = () => {
      primeHomepageBuilderEntryIfNeeded();
      setDiscoveryComplete(isHomeBuilderDiscoveryComplete());
      void refresh();
      window.requestAnimationFrame(() => focusHomepageBuilderWorkspace());
    };
    window.addEventListener("abraxas:homepage-workspace-focus", onFocus);
    window.addEventListener("abraxas:wallet-session", onFocus);
    return () => {
      window.removeEventListener("abraxas:homepage-workspace-focus", onFocus);
      window.removeEventListener("abraxas:wallet-session", onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!isHomepageStartBuildingHash()) return;
    primeHomepageBuilderEntryIfNeeded();
    setDiscoveryComplete(isHomeBuilderDiscoveryComplete());
    window.requestAnimationFrame(() => focusHomepageBuilderWorkspace());
  }, []);

  const enrollSandbox = useCallback(async () => {
    if (enrolling.current || sandboxExecutionBlocked || sessionChecking) return;
    setError(null);
    if (!overview || !hasPersistentAccountSession(overview)) {
      setError(mapSandboxEnrollError("account_session_required"));
      await refresh();
      return;
    }

    enrolling.current = true;
    setBusy(true);
    try {
      const res = await fetch("/api/sandbox/enroll", {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ application_name: "Sandbox application", expected_account_id: overview.native_account.account_id }),
      });
      const json = (await res.json()) as Parameters<typeof readSandboxKeyHandoff>[0] & { ok?: boolean; code?: string };
      if (!res.ok || json.ok !== true) {
        const code = json.code;
        if (code === "account_session_required" || code === "account_session_changed") {
          await refresh();
        }
        setError(mapSandboxEnrollError(code));
        return;
      }
      setKeyHandoff(readSandboxKeyHandoff(json));
    } catch {
      setError(mapSandboxEnrollError(undefined));
    } finally {
      enrolling.current = false;
      setBusy(false);
    }
  }, [sandboxExecutionBlocked, sessionChecking, overview, refresh]);

  if (keyHandoff) {
    return (
      <div className="abx-sandbox-entry" data-homepage-workspace="1" data-testid="home-build-with-abraxas">
        <SandboxOneTimeKeyHandoff handoff={keyHandoff} onDiscardKey={discardOneTimeKey} onContinue={() => {
          setKeyHandoff(null);
          void refresh().then(() => window.requestAnimationFrame(() => focusHomepageBuilderWorkspace()));
        }} />
      </div>
    );
  }

  const demoLink = (
    <Link className="abx-sandbox-entry__demo-link" href="/try">
      {HOMEPAGE_WORKSPACE_DEMO_LINK}
    </Link>
  );

  const showOptionalDiscovery =
    !discoveryComplete
    && mode !== "native_disabled"
    && mode !== "native_unavailable"
    && mode !== "loading";

  if (mode === "loading") {
    return (
      <div className="abx-sandbox-entry" data-homepage-workspace="1" data-testid="home-build-with-abraxas">
        <HomeBuilderEntryIntro loading={executionProbeLoading} ready={executionReady} />
        <p data-testid="home-workspace-session-pending" role="status">Checking for an existing workspace…</p>
      </div>
    );
  }

  return (
    <div className="abx-sandbox-entry" data-homepage-workspace="1" data-testid="home-build-with-abraxas">
      <HomeBuilderEntryIntro loading={executionProbeLoading} ready={executionReady} />

      {mode === "native_disabled" || mode === "native_unavailable" ? (
        <div className="abx-sandbox-entry__disabled">
          {mode === "native_unavailable" ? (
            <p role="status" className="abx-sandbox-entry__unavailable-msg">{sessionUnavailable ? "We couldn’t check your workspace. Try again before signing in." : HOMEPAGE_WORKSPACE_UNAVAILABLE_LEAD}</p>
          ) : null}
          <div className="abx-sandbox-entry__actions">
            <Link
              className="abx-premium-hero__cta abx-premium-hero__cta--primary"
              href={PUBLIC_NAV_EXPLORE_HREF}
            >
              {HOMEPAGE_WORKSPACE_STUDIO_CTA}
            </Link>
          </div>
          {sessionUnavailable && <Btn size="sm" variant="secondary" disabled={sessionChecking} onClick={() => void refresh()}>Retry workspace check</Btn>}
          {demoLink}
        </div>
      ) : null}

      {mode === "needs_account" && !sandboxExecutionBlocked ? (
        authMode === "ephemeral_wallet" ? (
          <BuilderActiveTask taskKey="authorize-wallet" title="Connect to continue" description="Use your Solana wallet to create a test workspace.">
            <NativeAccountSolanaPanel hideIntro onSuccess={() => { void refresh(); }} />
          </BuilderActiveTask>
        ) : (
          <HomeSandboxAccountAuth
            walletOnlyHint={walletOnlyWithoutAccount}
            onAccountReady={() => refresh()}
          />
        )
      ) : null}

      {mode === "ephemeral_sandbox_ready" ? (
        <HomeInlineSandboxWorkspace />
      ) : null}

      {(authMode === "ephemeral_wallet" || sandboxExecutionBlocked)
        && (mode === "needs_account" || mode === "ephemeral_sandbox_ready") ? (
        <details className="abx-builder-technical-panel">
          <summary className="abx-builder-technical-toggle">Set up an account-owned sandbox</summary>
          <p>Sign in to an Abraxas account to own a sandbox and return to it later.</p>
          {sandboxExecutionBlocked && <p>You can sign in now. Workspace setup is unavailable until execution is ready.</p>}
          <NativeAccountSolanaPanel persistentAccount hideIntro onSuccess={() => { void refresh(); }} />
        </details>
      ) : null}

      {mode === "needs_workspace" ? (
        <BuilderActiveTask
          taskKey="setup-workspace"
          title="Set up your test workspace"
          description={SANDBOX_WORKSPACE_STEP_LEAD}
          state={busy ? "pending" : error ? "failure" : "ready"}
          status={busy ? "Setting up workspace" : undefined}
          error={error}
          action={(
            <Btn
              size="sm"
              disabled={busy || sandboxExecutionBlocked || sessionChecking}
              loading={busy}
              onClick={() => void enrollSandbox()}
            >
              {HOMEPAGE_CTA_SET_UP_WORKSPACE}
            </Btn>
          )}
        />
      ) : null}

      {canOpenInlineWorkspace ? (
        <HomeBeginnerIntegrationStudio beginnerStandaloneSurface />
      ) : null}

      {!executionProbeLoading && !executionReady && mode !== "native_disabled" && mode !== "native_unavailable" && (
        <Btn size="sm" variant="secondary" onClick={retryExecutionReadiness}>Check sandbox availability again</Btn>
      )}

      {!canOpenInlineWorkspace && (mode === "has_workspace"
        ? <Btn href="/account/applications">Open your workspace</Btn>
        : <p><Link href="/account/applications">Already have an application? Open your workspace</Link></p>)}

      {showOptionalDiscovery ? (
        <details className="abx-home-build-with-optional">
          <summary>{HOMEPAGE_BUILDER_DISCOVERY_OPTIONAL_SUMMARY}</summary>
          <HomeBuilderDiscovery onComplete={() => setDiscoveryComplete(true)} />
        </details>
      ) : null}
    </div>
  );
}

/** Primary CTA for hero footer / closing — mirrors workspace session. */
export function HomeWorkspacePrimaryCta({ className }: { className?: string }) {
  const { mode } = useHomeWorkspaceSession();
  const primaryClass = `abx-premium-hero__cta abx-premium-hero__cta--primary ${className ?? ""}`.trim();

  const onStartBuilding: MouseEventHandler<HTMLAnchorElement> = (event) => {
    event.preventDefault();
    activateHomepageStartBuilding();
  };

  if (mode === "has_workspace") {
    return (
      <Link className={primaryClass} href="#build-with-abraxas" onClick={onStartBuilding}>
        {HOMEPAGE_CTA_OPEN_WORKSPACE}
      </Link>
    );
  }

  return (
    <Link className={primaryClass} href="#build-with-abraxas" onClick={onStartBuilding}>
      {HOMEPAGE_CTA_START_BUILDING}
    </Link>
  );
}
