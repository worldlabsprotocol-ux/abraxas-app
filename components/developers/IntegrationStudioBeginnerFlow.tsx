"use client";

import { useState } from "react";
import { BeginnerCreateTestAppPanel } from "@/components/developers/BeginnerCreateTestAppPanel";
import { BuilderActiveTask } from "@/components/developers/BuilderActiveTask";
import { IntegrationStudioRequestWorkbench } from "@/components/developers/IntegrationStudioRequestWorkbench";
import { Btn } from "@/components/redesign/ui";
import type { PolicyPackId } from "@/lib/partner/launchpad/policyPacks";
import type { IntegrationStudioPathId } from "@/lib/partner/integrationStudio/contract";
import { IntegrationStudioSessionHandoff } from "@/components/developers/IntegrationStudioSessionHandoff";
import { IntegrationStudioPolicyPackChooser } from "@/components/developers/IntegrationStudioPolicyPackChooser";
import { studioPackContract } from "@/lib/partner/integrationStudio/catalog";

type ExistingApp = { id: string; application_name: string; policy_id: string };
type Choice = "choose" | "new" | "existing" | "example";

export function IntegrationStudioBeginnerFlow({
  sessionChecked, signedIn, walletAuthorized, configuredAppId, configuredAppName, availableApps, choice,
  onChoiceChange, selectedAppId, onSelectedAppIdChange, autoRunTest,
  onAutoRunTestConsumed, packId, onPackIdChange, pathId, policyId, applicationName,
  onApplicationNameChange, onCreateSandbox, submitting, createError,
  workspaceStatusLine, onContinueWithWallet, onRefreshSession,
  sessionTechnicalDetail = null,
  walletSignInAvailable = true,
}: {
  sessionChecked: boolean;
  signedIn: boolean;
  walletAuthorized: boolean;
  configuredAppId: string | null;
  configuredAppName?: string;
  availableApps: ExistingApp[];
  choice: Choice;
  onChoiceChange: (choice: Choice) => void;
  selectedAppId: string | null;
  onSelectedAppIdChange: (id: string) => void;
  autoRunTest: boolean;
  onAutoRunTestConsumed: () => void;
  packId: PolicyPackId | null;
  onPackIdChange: (packId: PolicyPackId | null) => void;
  pathId: IntegrationStudioPathId;
  policyId: string | null;
  applicationName: string;
  onApplicationNameChange: (value: string) => void;
  onCreateSandbox: () => void;
  submitting: boolean;
  createError: string;
  workspaceStatusLine: string | null;
  onContinueWithWallet: () => void;
  onRefreshSession: () => void;
  sessionTechnicalDetail?: string | null;
  walletSignInAvailable?: boolean;
}) {
  const [showSessionTechnical, setShowSessionTechnical] = useState(false);
  if (!sessionChecked) {
    return (
      <BuilderActiveTask
        taskKey="check-session"
        testId="beginner-session-loading"
        title="Checking your workspace"
        description="We are confirming whether a sandbox session is already attached. If this takes more than a few seconds, check again or paste your sandbox API key on the next screen."
        state="pending"
        status="Confirming your session"
        action={
          <button type="button" className="abx-builder-inline-link" onClick={onRefreshSession}>
            Check session again
          </button>
        }
      />
    );
  }

  if (!signedIn && !walletAuthorized) {
    if (!walletSignInAvailable) {
      return (
        <BuilderActiveTask
          taskKey="authorize-sandbox-key"
          testId="beginner-sign-in-required"
          title="Attach your sandbox session"
          description="Wallet sign-in is not operational on this environment. Paste your sandbox API key to continue — fail-closed until a valid Launchpad session is attached."
          advanced={
            <details className="abx-builder-technical-panel">
              <summary className="abx-builder-technical-toggle">Why not wallet?</summary>
              <p>
                This demo keeps wallet authorization disabled. Your sandbox key is the authorized path for harness tests and
                portable receipt export when issuer env is configured.
              </p>
            </details>
          }
        >
          <IntegrationStudioSessionHandoff
            signedIn={false}
            applicationId={configuredAppId}
            onSessionChange={(authenticated) => {
              if (authenticated) onRefreshSession();
            }}
          />
        </BuilderActiveTask>
      );
    }
    return <BuilderActiveTask
      taskKey="authorize-wallet" testId="beginner-sign-in-required"
      title="Connect your application" description="Sign in to continue."
      action={<Btn size="sm" onClick={onContinueWithWallet}>Continue with wallet</Btn>}
      advanced={<details className="abx-builder-technical-panel" open={showSessionTechnical} onToggle={(event) => setShowSessionTechnical((event.target as HTMLDetailsElement).open)}>
        <summary className="abx-builder-technical-toggle">Technical details</summary>
        {sessionTechnicalDetail ? <p>{sessionTechnicalDetail}</p> : null}
        <button type="button" className="abx-builder-inline-link" onClick={onRefreshSession}>Check session again</button>
      </details>}
    />;
  }

  if (choice === "choose") {
    return <BuilderActiveTask taskKey="choose-integration" testId="beginner-integration-choice"
      title="Connect your application" description="Choose how you want to start."
      action={<div className="abx-builder-choice-list">
        <button type="button" onClick={() => onChoiceChange("new")}><strong>Create a new integration</strong><span>Set up a sandbox app and test it.</span></button>
        <button type="button" onClick={() => onChoiceChange("existing")}><strong>Connect an existing application</strong><span>Choose an app in this workspace.</span></button>
        <button type="button" onClick={() => onChoiceChange("example")}><strong>Try an example</strong><span>Local developer setup after a sandbox test.</span></button>
      </div>}
      advanced={<details className="abx-builder-technical-panel"><summary className="abx-builder-technical-toggle">Developer example</summary><p>The reference application runs locally and requires developer setup. Connect an application first, then open the example.</p></details>}
    />;
  }

  if (choice === "existing" && !configuredAppId) {
    if (!signedIn && selectedAppId && availableApps.length === 0) {
      return (
        <BuilderActiveTask
          taskKey="attach-launchpad-session"
          testId="beginner-launchpad-resume"
          title="Reattach your sandbox session"
          description="Your wallet is connected. Paste the sandbox API key shown when you created your test app to list it again."
        >
          <IntegrationStudioSessionHandoff
            signedIn={false}
            applicationId={selectedAppId}
            onSessionChange={(authenticated) => {
              if (authenticated) onRefreshSession();
            }}
          />
        </BuilderActiveTask>
      );
    }
    return <BuilderActiveTask taskKey="choose-existing-app" testId="beginner-existing-app"
      title="Choose your application" description="Only apps in your authorized workspace appear here."
      action={<div className="abx-builder-choice-list">
        {availableApps.map((app) => <button type="button" key={app.id} aria-pressed={selectedAppId === app.id} onClick={() => onSelectedAppIdChange(app.id)}><strong>{app.application_name}</strong><span>Use this application</span></button>)}
        {availableApps.length === 0 ? <p>No application is available yet. Create one to continue.</p> : null}
        <button type="button" onClick={() => onChoiceChange("new")}>Create a new integration</button>
        <button type="button" onClick={() => onChoiceChange("choose")}>Back</button>
      </div>}
    />;
  }

  if ((choice === "new" || choice === "example") && !configuredAppId) {
    if (!packId) {
      return (
        <BuilderActiveTask
          taskKey="choose-policy-pack"
          testId="beginner-policy-pack"
          title="Choose a policy pack"
          description="Select what your customers must prove before you create a sandbox test app."
          action={
            <IntegrationStudioPolicyPackChooser
              testId="beginner-policy-pack-chooser"
              packId={packId}
              onPackIdChange={onPackIdChange}
            />
          }
          advanced={
            <button type="button" className="abx-builder-inline-link" onClick={() => onChoiceChange("choose")}>
              Back
            </button>
          }
        />
      );
    }
    const selectedPackLabel = studioPackContract(packId)?.display_name ?? packId.replace(/_/g, " ");
    return (
      <BeginnerCreateTestAppPanel
        workspaceStatusLine={workspaceStatusLine}
        applicationName={applicationName}
        onApplicationNameChange={onApplicationNameChange}
        selectedPackLabel={selectedPackLabel}
        onChangePolicy={() => onPackIdChange(null)}
        onSubmit={onCreateSandbox}
        submitting={submitting}
        error={createError}
        onBack={() => onChoiceChange("choose")}
      />
    );
  }

  return <IntegrationStudioRequestWorkbench packId={packId} pathId={pathId} policyId={policyId} applicationName={configuredAppName}
    beginnerSurface autoRunOnReady={autoRunTest} startWithExample={choice === "example"} onAutoRunConsumed={onAutoRunTestConsumed}
    onRefreshSession={onRefreshSession} />;
}

