"use client";
// FILE: components/partner/launchpad/PartnerLaunchpadClient.tsx
// Self service Partner Launchpad — guided sandbox integration workspace.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader, ContentCard } from "@/components/redesign/RedesignContent";
import { Btn } from "@/components/redesign/ui";
import { LAUNCHPAD_TEST_SCENARIOS } from "@/lib/partner/launchpad/testScenarios";
import type { LaunchpadIntegrationDocs } from "@/lib/partner/launchpad/integrationDocs";
import { hasProductionLaunchpadCallback, isProductionLaunchpadCallback } from "@/lib/partner/launchpad/productionCallbackReadiness";
import { CUSTOM_LAUNCHPAD_CLAIMS, CUSTOM_LAUNCHPAD_POLICY_TEMPLATE_ID } from "@/lib/partner/launchpad/customPolicy";
import { SANDBOX_INSTITUTIONAL_PROTOCOL_ACCESS_SEQUENCE } from "@/lib/partner/sandboxInstitutionalProtocolAccess";
import { ABRAXAS_FONT_SANS, ABRAXAS_FONT_MONO } from "@/lib/abraxasTypography";
import { PartnerEventDeliveryPanel } from "@/components/partner/launchpad/PartnerEventDeliveryPanel";
import { PartnerWebhookDeliveryHealthPanel } from "@/components/partner/launchpad/PartnerWebhookDeliveryHealthPanel";
import { PolicyChangeControlLaunchpadSlot } from "@/components/partner/launchpad/PolicyChangeControlLaunchpadSlot";
import { PartnerSandboxReadinessPanel } from "@/components/partner/launchpad/PartnerSandboxReadinessPanel";
import { PartnerActionControlPlanePanel } from "@/components/partner/launchpad/PartnerActionControlPlanePanel";
import { CircleSettlementLaunchpadPanel } from "@/components/partner/launchpad/CircleSettlementLaunchpadPanel";
import {
  launchpadHealthChecksForUi,
  shouldRenderPolicyChangeControlUi,
} from "@/lib/partner/launchpad/policyChangeControlUi";
import { selectLaunchpadResumeAppId } from "@/lib/partner/activationPath";
import { launchpadErrorFromResponse } from "@/lib/partner/launchpad/publicErrorMessages";
import { PartnerSandboxTestConsolePanel } from "@/components/partner/launchpad/PartnerSandboxTestConsolePanel";
import { nativeAccountApplicationsHref } from "@/lib/account/nativeAccountSignInEntry";
import { CustomerJourneyNav } from "@/components/account/CustomerJourneyNav";
import { PartnerSovereignTrustExecutionPanel } from "@/components/partner/launchpad/PartnerSovereignTrustExecutionPanel";
import { PartnerGoLiveReadinessPanel } from "@/components/partner/launchpad/PartnerGoLiveReadinessPanel";
import { PartnerIntegrationHandoffPanel } from "@/components/partner/launchpad/PartnerIntegrationHandoffPanel";
import { PartnerStarterKitPanel } from "@/components/partner/launchpad/PartnerStarterKitPanel";
import { PartnerLaunchpadConnectPanel } from "@/components/partner/launchpad/PartnerLaunchpadConnectPanel";
import {
  mapLegacyLaunchpadStep,
  stageNavigationTarget,
  type LaunchpadJourneyResolution,
} from "@/lib/partner/launchpad/journeyState";
import type { ApplicationPoliciesSummary } from "@/lib/partner/launchpad/applicationPolicyBindings";
import { PartnerIntegrationHealthPanel } from "@/components/partner/launchpad/PartnerIntegrationHealthPanel";
import { InstitutionalSandboxFirstVerificationCard } from "@/components/partner/launchpad/InstitutionalSandboxFirstVerificationCard";
import { PartnerUniversalReadinessPanel } from "@/components/partner/launchpad/PartnerUniversalReadinessPanel";
import type { UniversalReadinessDiagnostic } from "@/lib/partner/universalIntegration/readinessDiagnostic";
import { PartnerIntegrationPerformancePanel } from "@/components/partner/launchpad/PartnerIntegrationPerformancePanel";
import { PartnerPilotProgressPanel } from "@/components/partner/launchpad/PartnerPilotProgressPanel";
import { LaunchpadFocusedStepNav } from "@/components/partner/launchpad/LaunchpadFocusedStepNav";
import { LaunchpadStageGuide } from "@/components/partner/launchpad/LaunchpadStageGuide";
import { LaunchpadStageFooter } from "@/components/partner/launchpad/LaunchpadStageFooter";
import { PartnerApplicationPoliciesPanel } from "@/components/partner/launchpad/PartnerApplicationPoliciesPanel";
import { humanIntegrationEventLabel } from "@/lib/partner/launchpad/firstSuccessUx";
import { PartnerBindingProductionPanel } from "@/components/partner/launchpad/PartnerBindingProductionPanel";
import { EnvironmentBadge } from "@/components/product/EnvironmentBadge";
import type { ModeCCommandRailItem } from "@/components/product/ModeCCommandRail";
import { EligibilityPolicyCard } from "@/components/product/EligibilityPolicyCard";
import { PartnerFlowRequestPanel } from "@/components/partner/launchpad/PartnerFlowRequestPanel";
import { PolicyVersionPlannerPanel } from "@/components/partner/launchpad/PolicyVersionPlannerPanel";
import { NetworkReadinessPanel } from "@/components/partner/launchpad/NetworkReadinessPanel";
import { OnchainGateDeploymentPanel } from "@/components/partner/launchpad/OnchainGateDeploymentPanel";
import { TestnetGateDeploymentKitCard } from "@/components/partner/launchpad/TestnetGateDeploymentKitCard";
import { OnchainVerifierConformanceCard } from "@/components/partner/launchpad/OnchainVerifierConformanceCard";
import { GO_LIVE_REVIEW_ENTRY } from "@/lib/partner/launchpad/goLiveReadiness/contract";
import { PolicyProposalForm } from "@/components/partner/policyProposal/PolicyProposalForm";
import { POLICY_PROPOSAL_NOTICE } from "@/lib/partner/policyProposal/contract";
import { LaunchpadApplicationNav } from "@/components/partner/launchpad/LaunchpadApplicationNav";
import { LaunchpadOperationalInspector } from "@/components/partner/launchpad/LaunchpadOperationalInspector";
import { AbxInstitutionalWorkspaceShell } from "@/components/design/AbxInstitutionalWorkspaceShell";
import { InstitutionalTaskOnboardingPanel } from "@/components/developers/InstitutionalTaskOnboardingPanel";
import { InstitutionalVerificationRequirementsPanel } from "@/components/developers/InstitutionalVerificationRequirementsPanel";
import { deriveInstitutionalTaskOnboarding, type InstitutionalTaskStepId } from "@/lib/partner/launchpad/institutionalTaskOnboarding";
import { INSTITUTIONAL_INTEGRATION_WORKSPACE_HREF } from "@/lib/partner/launchpad/institutionalActivationEntry";
import {
  deriveInstitutionalLaunchpadBlocker,
  institutionalTaskStepToWizardStage,
} from "@/lib/partner/launchpad/institutionalLaunchpadStepMapping";
import { parseOperationalHealthPayload } from "@/lib/partner/launchpad/institutionalSandboxFirstVerificationCardState";
import { InstitutionalLaunchpadOperationsPanel } from "@/components/partner/launchpad/InstitutionalLaunchpadOperationsPanel";
import type { OperationalHealthPayload } from "@/lib/partner/launchpad/institutionalSandboxFirstVerificationCardState";
import {
  buildInstitutionalLaunchpadHref,
  launchpadStagePanelDomId,
  parseLaunchpadApplicationIdFromSearch,
  parseLaunchpadStageFromSearch,
} from "@/lib/partner/launchpad/launchpadDeepLink";
import { resolveLaunchpadConnectPrimaryHref } from "@/lib/partner/launchpad/launchpadConnectNavigation";
import {
  claimApplicationMembershipWithApiKey,
  establishLaunchpadSessionWithAccount,
  establishLaunchpadSessionWithApiKey,
} from "@/lib/partner/launchpad/launchpadSessionClient";

const FONT = ABRAXAS_FONT_SANS;
const MONO = ABRAXAS_FONT_MONO;

type WizardStep = "verify" | "test_app" | "connect" | "test" | "go_live" | "advanced";

interface PolicyTemplate {
  id: string;
  label: string;
  user_explanation: string;
  disclosed_result?: string;
  required_claims?: string[];
  minimum_assurance?: string;
  receipt_lifetime_hours?: number;
  intended_use_examples?: string[];
  partner_receives?: string;
  partner_does_not_receive?: string[];
  production_suitability?: string;
}

interface ApplicationSummary {
  id: string;
  public_slug: string;
  application_name: string;
  display_name: string;
  environment: string;
  policy_template_id: string;
  policy_id: string;
  allowed_return_urls: string[];
  status: string;
  key_prefix: string | null;
  integration_status: string;
}

interface Workspace {
  can_create_application?: boolean;
  partner_id: string;
  display_name: string;
  environment: string;
  applications: ApplicationSummary[];
  policy_change_control_available?: boolean;
}

interface ActivityEvent {
  id: string;
  event_type: string;
  public_code: string | null;
  created_at: string;
}

interface DomainVerification {
  hostname: string;
  challenge_token: string;
  status: "pending" | "verified" | "expired" | "failed";
  expires_at: string;
  verified_at: string | null;
  last_error: string | null;
}

interface IntegrationHealth {
  overall: "pass" | "action_required" | "blocked";
  checks: Array<{ id: string; label: string; status: "pass" | "action_required" | "blocked"; detail: string }>;
  universal_readiness?: UniversalReadinessDiagnostic;
}

const STEPS: { id: WizardStep; label: string; description: string }[] = [
  { id: "verify", label: "Verify", description: "What do you need to verify?" },
  { id: "test_app", label: "Test app", description: "Your private verification test environment" },
  { id: "connect", label: "Connect", description: "Connect Abraxas to your website or app" },
  { id: "test", label: "Test", description: "Run a customer verification" },
  { id: "go_live", label: "Go live", description: "Activate production" },
];

export function PartnerLaunchpadClient({
  policyChangeControlAvailable = false,
}: {
  policyChangeControlAvailable?: boolean;
} = {}) {
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [policies, setPolicies] = useState<PolicyTemplate[]>([]);
  const [step, setStep] = useState<WizardStep>("verify");
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const initialStepResolved = useRef(false);
  const merchantJourneyStepSynced = useRef(false);
  const stagePanelRef = useRef<HTMLDivElement | null>(null);
  const [error, setError] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [nativeAccountSignedIn, setNativeAccountSignedIn] = useState(false);
  const [accountResumeBusy, setAccountResumeBusy] = useState(false);
  const [showOneTimeClaim, setShowOneTimeClaim] = useState(false);
  const provisionLock = useRef(false);
  const pendingProvision = useRef<{ partnerId: string; body: string } | null>(null);
  const [provisionState, setProvisionState] = useState<"idle" | "provisioning" | "retry" | "workspace">("idle");
  const [revealedKey, setRevealedKey] = useState<string | null>(null);
  const [revealedProductionKey, setRevealedProductionKey] = useState<string | null>(null);
  const [activeAppId, setActiveAppId] = useState<string | null>(null);
  const [workspaceAttempt, setWorkspaceAttempt] = useState(0);
  const [docs, setDocs] = useState<LaunchpadIntegrationDocs | null>(null);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [testResult, setTestResult] = useState<Record<string, unknown> | null>(null);
  const [copyFeedback, setCopyFeedback] = useState("");
  const [domainVerifications, setDomainVerifications] = useState<DomainVerification[]>([]);
  const [domainChallenge, setDomainChallenge] = useState<{ hostname: string; record_name: string; record_value: string; expires_at: string } | null>(null);
  const [integrationHealth, setIntegrationHealth] = useState<IntegrationHealth | null>(null);
  const [merchantJourney, setMerchantJourney] = useState<LaunchpadJourneyResolution | null>(null);
  const [policySummary, setPolicySummary] = useState<ApplicationPoliciesSummary | null>(null);
  const [journeyEvidence, setJourneyEvidence] = useState<{
    verified_receipt_count: number;
    starter_kit_evidenced: boolean;
    active_sandbox_key: boolean;
    hosted_handoff_completed_count?: number;
    receipt_verification_succeeded_count?: number;
  } | null>(null);
  const [institutionalHealthView, setInstitutionalHealthView] =
    useState<OperationalHealthPayload | null>(null);

  const [applicationName, setApplicationName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [policyTemplateId, setPolicyTemplateId] = useState("age_21_retail");
  const [returnUrl, setReturnUrl] = useState("http://localhost:3000/callback");
  const [newReturnUrl, setNewReturnUrl] = useState("");
  const [customPolicyName, setCustomPolicyName] = useState("Protocol eligibility");
  const [customPolicyExplanation, setCustomPolicyExplanation] = useState("Confirm the holder meets this protocol's eligibility requirements.");
  const [customClaimIds, setCustomClaimIds] = useState<string[]>(["identity_verified"]);
  const [customAssurance, setCustomAssurance] = useState("L2");
  const [customReceiptHours, setCustomReceiptHours] = useState("24");

  const activeApp = useMemo(
    () => workspace?.applications.find((app) => app.id === activeAppId) ?? null,
    [workspace, activeAppId],
  );
  const productionCallbackReady = activeApp
    ? hasProductionLaunchpadCallback(activeApp.allowed_return_urls)
    : false;
  const productionCallback = activeApp?.allowed_return_urls.find((url) => isProductionLaunchpadCallback(url)) ?? null;
  const productionDomainVerified = Boolean(productionCallback && domainVerifications.some((verification) => {
    try { return verification.status === "verified" && new URL(productionCallback).hostname.toLowerCase() === verification.hostname.toLowerCase(); } catch { return false; }
  }));
  const institutionalFocus = useMemo(() => {
    if (activeApp?.policy_template_id === "sandbox_institutional_protocol_access") return true;
    if (policyTemplateId === "sandbox_institutional_protocol_access") return true;
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const template = params.get("template") ?? params.get("pack");
      if (template === "sandbox_institutional_protocol_access") return true;
      const returnHref = params.get("return") ?? "";
      if (returnHref.includes(INSTITUTIONAL_INTEGRATION_WORKSPACE_HREF)) return true;
    }
    return false;
  }, [activeApp?.policy_template_id, policyTemplateId]);
  const policiesForVerifyStep = useMemo(() => {
    if (!institutionalFocus) return policies;
    const institutional = policies.filter((p) => p.id === "sandbox_institutional_protocol_access");
    const remainder = policies.filter((p) => p.id !== "sandbox_institutional_protocol_access");
    return [...institutional, ...remainder];
  }, [policies, institutionalFocus]);
  const refreshInstitutionalOperationalHealth = useCallback(async () => {
    if (!activeApp || activeApp.policy_template_id !== "sandbox_institutional_protocol_access") {
      setInstitutionalHealthView(null);
      return;
    }
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/integration-health`, {
      credentials: "include",
      cache: "no-store",
    });
    const body = await res.json().catch(() => null);
    const parsed = parseOperationalHealthPayload(body);
    if (res.ok && parsed) {
      setInstitutionalHealthView(parsed);
    }
  }, [activeApp]);

  useEffect(() => {
    void refreshInstitutionalOperationalHealth();
  }, [refreshInstitutionalOperationalHealth]);

  const institutionalActivation = institutionalHealthView?.institutional_activation ?? null;

  const institutionalTaskOnboarding = useMemo(
    () =>
      deriveInstitutionalTaskOnboarding({
        hasInstitutionalApplication: activeApp?.policy_template_id === "sandbox_institutional_protocol_access",
        applicationId: activeApp?.id ?? null,
        binding: activeApp
          ? { policy_id: activeApp.policy_id, policy_template_id: activeApp.policy_template_id }
          : null,
        activation: institutionalActivation,
        hostedVerificationHref: activeApp
          ? `/partner/verify?app=${encodeURIComponent(activeApp.public_slug)}`
          : null,
      }),
    [activeApp, institutionalActivation],
  );

  const institutionalOnboardingTestComplete = useMemo(
    () => institutionalTaskOnboarding.steps.find((s) => s.id === "test_verification")?.status === "complete",
    [institutionalTaskOnboarding],
  );

  const institutionalBlocker = useMemo(
    () => deriveInstitutionalLaunchpadBlocker({
      health: institutionalHealthView
        ? {
          status: institutionalHealthView.status,
          verification_failures: institutionalHealthView.verification_failures ?? 0,
          verification_attempts: institutionalHealthView.verification_attempts ?? 0,
        } as never
        : null,
      activation: institutionalActivation,
      onboardingCompleteThroughTest: institutionalOnboardingTestComplete,
    }),
    [institutionalHealthView, institutionalActivation, institutionalOnboardingTestComplete],
  );

  function selectInstitutionalTaskStep(taskStepId: InstitutionalTaskStepId) {
    const wizardStage = institutionalTaskStepToWizardStage(taskStepId);
    if (taskStepId === "configure_policy") {
      navigateToStage("connect");
      return;
    }
    if (taskStepId === "view_receipt" && activeApp) {
      window.location.assign(
        `${INSTITUTIONAL_INTEGRATION_WORKSPACE_HREF}?application=${encodeURIComponent(activeApp.id)}`,
      );
      return;
    }
    navigateToStage(wizardStage);
  }

  function runInstitutionalPrimaryAction() {
    const current = institutionalTaskOnboarding.steps.find(
      (s) => s.id === institutionalTaskOnboarding.current_step_id,
    );
    if (!current) return;
    if (current.id === "create_application" && !activeApp) {
      void provisionApplication();
      return;
    }
    if (current.id === "choose_verification") {
      navigateToStage("verify");
      return;
    }
    if (current.id === "configure_policy" && activeApp) {
      window.location.assign(
        `${INSTITUTIONAL_INTEGRATION_WORKSPACE_HREF}?application=${encodeURIComponent(activeApp.id)}`,
      );
      return;
    }
    if (current.id === "production_activation") {
      navigateToStage("go_live");
      return;
    }
    selectInstitutionalTaskStep(current.id);
  }
  const pccUiAvailable = shouldRenderPolicyChangeControlUi(policyChangeControlAvailable)
    && (workspace?.policy_change_control_available === undefined
      || workspace.policy_change_control_available === true);
  const healthChecks = launchpadHealthChecksForUi(
    integrationHealth?.checks ?? [],
    pccUiAvailable,
  );

  const refreshWorkspace = useCallback(async () => {
    const res = await fetch("/api/launchpad/applications", { credentials: "include" });
    const data = await res.json();
    if (res.ok && data.workspace) {
      setWorkspace(data.workspace);
      const search = typeof window !== "undefined" ? window.location.search : "";
      const requested = parseLaunchpadApplicationIdFromSearch(search);
      const resumeId = selectLaunchpadResumeAppId(data.workspace.applications, requested);
      const applications = data.workspace.applications as ApplicationSummary[];
      setActiveAppId((current) => applications.some((app) => app.id === current)
        ? current
        : requested && requested !== resumeId ? null : resumeId);
      if (requested && requested !== resumeId) {
        setError("This application is unavailable in your current workspace. Choose an application you can access.");
      }
      setAuthenticated(true);
      if (!initialStepResolved.current) {
        initialStepResolved.current = true;
        const requestedStep = parseLaunchpadStageFromSearch(search);
        setStep(requestedStep ?? "verify");
        if (requestedStep) {
          merchantJourneyStepSynced.current = true;
        }
      }
    } else {
      setWorkspace(null);
      setAuthenticated(false);
      setError("Could not load your authorized applications. Retry opening your workspace.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      setLoading(true);
      setError("");
      try {
        const [sessionRes, policiesRes] = await Promise.all([
          fetch("/api/launchpad/auth/session", { credentials: "include", signal: controller.signal }),
          fetch("/api/launchpad/policies", { signal: controller.signal }),
        ]);
        const sessionData = await sessionRes.json();
        const policiesData = await policiesRes.json();
        if (controller.signal.aborted) return;
        if (policiesData.policies) setPolicies(policiesData.policies);
        if (typeof window !== "undefined" && policiesData.policies?.length) {
          const requestedTemplate = new URLSearchParams(window.location.search).get("template")
            ?? new URLSearchParams(window.location.search).get("pack");
          if (requestedTemplate && policiesData.policies.some((policy: PolicyTemplate) => policy.id === requestedTemplate)) {
            setPolicyTemplateId(requestedTemplate);
          }
        }
        if (sessionData.authenticated) {
          await refreshWorkspace();
        } else if (typeof window !== "undefined") {
          const nativeRes = await fetch("/api/auth/native/session", { credentials: "include", signal: controller.signal });
          const nativeData = (await nativeRes.json()) as { authenticated?: boolean };
          if (controller.signal.aborted) return;
          setNativeAccountSignedIn(Boolean(nativeData.authenticated));
          if (nativeData.authenticated) {
            const appId = parseLaunchpadApplicationIdFromSearch(window.location.search);
            const resumed = await establishLaunchpadSessionWithAccount({ applicationId: appId });
            if (resumed.ok) {
              await refreshWorkspace();
            } else if (resumed.status === 403 && appId) {
              setShowOneTimeClaim(true);
            }
          }
        }
      } catch {
        if (controller.signal.aborted) return;
        setWorkspace(null);
        setAuthenticated(false);
        setError("Launchpad could not load your workspace. Retry to continue.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [refreshWorkspace, workspaceAttempt]);

  useEffect(() => {
    if (!activeApp) return;
    void (async () => {
      const [docsRes, activityRes] = await Promise.all([
        fetch(`/api/launchpad/applications/${activeApp.id}/integration-docs`, { credentials: "include" }),
        fetch(`/api/launchpad/applications/${activeApp.id}/activity`, { credentials: "include" }),
      ]);
      const docsData = await docsRes.json();
      const activityData = await activityRes.json();
      if (docsData.docs) setDocs(docsData.docs);
      if (activityData.events) setActivity(activityData.events);
    })();
  }, [activeApp]);

  const refreshDomainVerification = useCallback(async () => {
    if (!activeApp) return;
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/domain-verification`, { credentials: "include" });
    const data = await res.json();
    if (res.ok) setDomainVerifications(data.verifications ?? []);
  }, [activeApp]);

  const refreshIntegrationHealth = useCallback(async () => {
    if (!activeApp) return;
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/health`, {
      credentials: "include",
      cache: "no-store",
    });
    const data = await res.json();
    if (res.ok) setIntegrationHealth(data);
  }, [activeApp]);

  useEffect(() => { void refreshDomainVerification(); }, [refreshDomainVerification]);
  useEffect(() => { void refreshIntegrationHealth(); }, [refreshIntegrationHealth]);

  const refreshMerchantJourney = useCallback(async () => {
    if (!activeApp) {
      setMerchantJourney(null);
      setPolicySummary(null);
      return;
    }
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/merchant-journey`, {
      credentials: "include",
      cache: "no-store",
    });
    const data = await res.json() as {
      journey?: LaunchpadJourneyResolution;
      summary?: ApplicationPoliciesSummary;
      evidence?: {
        verified_receipt_count: number;
        starter_kit_evidenced: boolean;
        active_sandbox_key: boolean;
        hosted_handoff_completed_count?: number;
        receipt_verification_succeeded_count?: number;
      };
    };
    if (res.ok && data.journey) {
      setMerchantJourney(data.journey);
      setPolicySummary(data.summary ?? null);
      setJourneyEvidence(data.evidence ?? null);
    }
  }, [activeApp]);

  useEffect(() => { void refreshMerchantJourney(); }, [refreshMerchantJourney]);

  useEffect(() => {
    if (!merchantJourney) return;
    const search = typeof window !== "undefined" ? window.location.search : "";
    if (parseLaunchpadStageFromSearch(search)) return;
    if (merchantJourneyStepSynced.current) return;
    merchantJourneyStepSynced.current = true;
    setStep(merchantJourney.currentStage as WizardStep);
  }, [merchantJourney]);


  useEffect(() => {
    const firstReturnUrl = activeApp?.allowed_return_urls[0];
    if (firstReturnUrl && !activeApp.allowed_return_urls.includes(returnUrl)) {
      setReturnUrl(firstReturnUrl);
    }
  }, [activeApp, returnUrl]);

  async function signInWithKey() {
    setError("");
    const result = await establishLaunchpadSessionWithApiKey(apiKeyInput);
    if (!result.ok) {
      setError("Could not sign in. Check your sandbox key and try again.");
      return;
    }
    setApiKeyInput("");
    setShowOneTimeClaim(false);
    setAuthenticated(true);
    await refreshWorkspace();
  }

  async function signInWithAccount() {
    setError("");
    setAccountResumeBusy(true);
    try {
      const appId =
        typeof window !== "undefined"
          ? parseLaunchpadApplicationIdFromSearch(window.location.search)
          : null;
      const result = await establishLaunchpadSessionWithAccount({ applicationId: appId });
      if (!result.ok) {
        if (result.status === 403 && appId) {
          setShowOneTimeClaim(true);
          setError("One-time API key proof is required to link this application to your account.");
        } else {
          setError(result.code === "invalid_input" ? "Choose an app to continue." : "Could not open your workspace. Try again.");
        }
        return;
      }
      setShowOneTimeClaim(false);
      setAuthenticated(true);
      await refreshWorkspace();
    } finally {
      setAccountResumeBusy(false);
    }
  }

  async function claimMembershipAndResume() {
    setError("");
    setAccountResumeBusy(true);
    try {
      const claim = await claimApplicationMembershipWithApiKey(apiKeyInput);
      if (!claim.ok) {
        setError(claim.code === "api_key_invalid" ? "API key not recognized" : "Could not link application");
        return;
      }
      setApiKeyInput("");
      setShowOneTimeClaim(false);
      setAuthenticated(true);
      await refreshWorkspace();
    } finally {
      setAccountResumeBusy(false);
    }
  }

  async function signOut() {
    if (provisionLock.current) return;
    pendingProvision.current = null;
    setProvisionState("idle");
    await fetch("/api/launchpad/auth/session", { method: "DELETE", credentials: "include" });
    setAuthenticated(false);
    setWorkspace(null);
    setActiveAppId(null);
    setStep("verify");
    initialStepResolved.current = false;
    merchantJourneyStepSynced.current = false;
    setRevealedKey(null);
  }

  async function provisionApplication() {
    if (provisionLock.current) return;
    const partnerId = workspace?.partner_id;
    if (!workspace?.can_create_application || !partnerId) {
      setError("An authorized organization session is required to create an application.");
      return;
    }
    provisionLock.current = true;
    setProvisionState("provisioning");
    setError("");
    const body = pendingProvision.current?.partnerId === partnerId ? pendingProvision.current.body : JSON.stringify({
      application_name: applicationName,
      display_name: displayName || applicationName,
      partner_id: partnerId,
      policy_template_id: policyTemplateId,
      custom_policy: policyTemplateId === CUSTOM_LAUNCHPAD_POLICY_TEMPLATE_ID ? {
        name: customPolicyName,
        user_explanation: customPolicyExplanation,
        required_claim_ids: customClaimIds,
        minimum_assurance: customAssurance,
        receipt_lifetime_hours: Number(customReceiptHours),
      } : undefined,
      return_url: returnUrl,
      idempotency_key: `launchpad-${partnerId}-${policyTemplateId}`,
    });
    pendingProvision.current = { partnerId, body };
    try {
      const res = await fetch("/api/launchpad/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body,
      });
      const data = await res.json();
      if (!res.ok) {
        const canRetry = res.status >= 500 || res.status === 408 || res.status === 429;
        if (!canRetry) pendingProvision.current = null;
        setProvisionState(canRetry ? "retry" : "idle");
        setError(canRetry ? "We couldn’t confirm that the application was created. Retry the same setup."
          : launchpadErrorFromResponse(data, "We couldn’t create the application. Check the setup and your access."));
        return;
      }
      const id = data.application?.application_id;
      if (typeof id !== "string" || !id) throw new Error("Missing application ID");
      pendingProvision.current = null;
      if (data.api_key) setRevealedKey(data.api_key);
      setActiveAppId(id);
      setAuthenticated(true);
      const url = new URL(window.location.href);
      url.searchParams.set("application", id);
      url.searchParams.set("view", "test_app");
      url.searchParams.set("step", "test_app");
      window.history.replaceState(window.history.state, "", url);
      setStep("test_app");
      try {
        await refreshWorkspace();
        setProvisionState("idle");
      } catch {
        setProvisionState("workspace");
        setError("The application was created. Reload the workspace to open it.");
      }
    } catch {
      setProvisionState("retry");
      setError("The connection was interrupted. Retry the same setup to check whether the application was created.");
    } finally {
      provisionLock.current = false;
    }
  }

  async function runScenario(scenarioId: string) {
    if (!activeApp) return;
    setTestResult(null);
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/test`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ scenario_id: scenarioId, return_url: returnUrl }),
    });
    const data = await res.json();
    if (res.ok) setTestResult(data.result);
    else setError(data.error ?? "Test failed");
    const activityRes = await fetch(`/api/launchpad/applications/${activeApp.id}/activity`, { credentials: "include" });
    const activityData = await activityRes.json();
    if (activityData.events) setActivity(activityData.events);
    await refreshIntegrationHealth();
    await refreshMerchantJourney();
  }

  async function addReturnUrl() {
    if (!activeApp || !newReturnUrl.trim()) return;
    setError("");
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/return-urls`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ return_url: newReturnUrl.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not add callback URL");
      return;
    }
    setReturnUrl(newReturnUrl.trim());
    setNewReturnUrl("");
    await refreshWorkspace();
    await refreshIntegrationHealth();
    await refreshMerchantJourney();
  }

  async function removeReturnUrl(url: string) {
    if (!activeApp) return;
    setError("");
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/return-urls`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ return_url: url }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Keep one callback URL configured before removing another.");
      return;
    }
    const remaining = (data.allowed_return_urls as string[] | undefined) ?? [];
    if (url === returnUrl && remaining[0]) setReturnUrl(remaining[0]);
    await refreshWorkspace();
    await refreshIntegrationHealth();
    await refreshMerchantJourney();
  }

  async function requestProduction() {
    if (!activeApp) return;
    if (!productionCallbackReady || !productionDomainVerified) {
      setError("Add an HTTPS callback and verify its domain before requesting Production review.");
      setStep("test_app");
      return;
    }
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/go-live`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Review request was not accepted");
      setStep("go_live");
      return;
    }
    await refreshWorkspace();
    await refreshIntegrationHealth();
    await refreshMerchantJourney();
    setStep("go_live");
  }

  async function createDomainChallenge() {
    if (!activeApp || !productionCallback) return;
    setError("");
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/domain-verification`, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
      body: JSON.stringify({ return_url: productionCallback }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error ?? "Could not create domain challenge"); return; }
    setDomainChallenge(data.verification);
    await refreshDomainVerification();
    await refreshIntegrationHealth();
    await refreshMerchantJourney();
  }

  async function verifyDomainChallenge() {
    if (!activeApp || !productionCallback) return;
    setError("");
    const res = await fetch(`/api/launchpad/applications/${activeApp.id}/domain-verification`, {
      method: "POST", headers: { "Content-Type": "application/json" }, credentials: "include",
      body: JSON.stringify({ return_url: productionCallback, action: "verify" }),
    });
    const data = await res.json();
    if (!res.ok) { setError(data.error ?? "DNS record is not visible yet. Wait a few minutes and try again."); return; }
    await refreshDomainVerification();
    await refreshIntegrationHealth();
    await refreshMerchantJourney();
  }

  function copyText(text: string) {
    void navigator.clipboard.writeText(text).then(() => {
      setCopyFeedback("Copied");
      setTimeout(() => setCopyFeedback(""), 2000);
    });
  }

  const activeSandboxKey = Boolean(activeApp?.key_prefix);
  const productionActivated = activeApp?.environment === "production";
  const journey = merchantJourney;

  const launchpadOperationsItems = useMemo((): ModeCCommandRailItem[] => {
    if (institutionalFocus || !activeApp || !journey) return [];
    return [
      {
        id: "env",
        label: "Environment",
        value: productionActivated ? "Production activated" : "Sandbox",
        tone: productionActivated ? "live" : "sandbox",
      },
      {
        id: "policy",
        label: "Policy",
        value: activeApp.policy_id,
        tone: "neutral",
      },
      {
        id: "app",
        label: "Application",
        value: activeApp.display_name || activeApp.application_name,
        tone: "neutral",
      },
      {
        id: "readiness",
        label: "Readiness",
        value: journey.statusLine || journey.primaryAction.label,
        tone: journey.primaryAction.enabled ? (journey.testPassed ? "ready" : "neutral") : "blocked",
      },
    ];
  }, [activeApp, institutionalFocus, journey, productionActivated]);

  const focusedMerchantStep =
    step === "advanced" ? (journey?.currentStage ?? "verify") : step;

  function goToAdjacentLaunchpadStep(direction: "back" | "forward") {
    const order = STEPS.map((s) => s.id).filter((id) => id !== "advanced") as WizardStep[];
    const idx = order.indexOf(focusedMerchantStep as WizardStep);
    if (idx < 0) return;
    const target = direction === "back" ? order[idx - 1] : order[idx + 1];
    if (target) navigateToStage(target);
  }

  function syncLaunchpadStageInUrl(resolved: WizardStep) {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    params.set("view", resolved);
    params.set("step", resolved);
    if (activeApp?.id) params.set("application", activeApp.id);
    const next = `${window.location.pathname}?${params.toString()}`;
    window.history.replaceState(null, "", next);
  }

  function focusLaunchpadStagePanel(_resolved: WizardStep) {
    stagePanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function navigateToStage(target: WizardStep) {
    if (!journey || !activeApp) {
      setStep(target);
      syncLaunchpadStageInUrl(target);
      focusLaunchpadStagePanel(target);
      return;
    }
    const institutionalConnectHref = resolveLaunchpadConnectPrimaryHref({
      policyTemplateId: activeApp.policy_template_id,
      applicationId: activeApp.id,
      primaryCta: journey.primaryAction.cta,
      stage: target === "connect" ? "connect" : journey.currentStage,
    });
    if (institutionalConnectHref && target === "connect") {
      window.location.assign(institutionalConnectHref);
      return;
    }
    const merchantStage = target === "advanced" ? journey.currentStage : target;
    const resolved = stageNavigationTarget(merchantStage, {
      application: activeApp,
      configuredPolicyCount: policySummary?.configured_count ?? 1,
      verifiedReceiptCount: journeyEvidence?.verified_receipt_count ?? 0,
      activeSandboxKey: journeyEvidence?.active_sandbox_key ?? activeSandboxKey,
      starterKitEvidenced: journeyEvidence?.starter_kit_evidenced ?? journey.integrationFilesReady,
    }) as WizardStep;
    const stageMeta = journey.stages.find((item) => item.id === merchantStage);
    if (stageMeta && !stageMeta.navigable) {
      setError(stageMeta.detail ?? "Complete the previous step first.");
      setStep(resolved);
      syncLaunchpadStageInUrl(resolved);
      focusLaunchpadStagePanel(resolved);
      return;
    }
    setError("");
    const unchanged = step === resolved;
    setStep(resolved);
    syncLaunchpadStageInUrl(resolved);
    focusLaunchpadStagePanel(resolved);
    if (unchanged) {
      const label = STEPS.find((item) => item.id === resolved)?.label ?? "this step";
      setCopyFeedback(`Showing ${label} — continue below.`);
      setTimeout(() => setCopyFeedback(""), 3500);
    }
  }

  useEffect(() => {
    if (typeof window === "undefined" || loading) return;
    const requestedStep = parseLaunchpadStageFromSearch(window.location.search);
    if (!requestedStep) return;
    focusLaunchpadStagePanel(requestedStep);
  }, [loading, step]);

  useEffect(() => {
    if (!institutionalFocus || loading) return;
    if (parseLaunchpadStageFromSearch(typeof window !== "undefined" ? window.location.search : "")) return;
    const wizardStage = institutionalTaskStepToWizardStage(institutionalTaskOnboarding.current_step_id);
    setStep(wizardStage);
  }, [institutionalFocus, institutionalTaskOnboarding.current_step_id, loading]);

  if (loading) {
    return (
      <RedesignPage hidePrimaryAction accent="developer" maxWidth={1200}>
        <PageHeader eyebrow="Abraxas" title="Launchpad" subtitle="Loading workspace…" />
      </RedesignPage>
    );
  }

  const showWorkspaceSignIn = !authenticated && !workspace?.applications.length;

  return (
    <RedesignPage hidePrimaryAction accent="developer" maxWidth={showWorkspaceSignIn ? 760 : institutionalFocus ? 1040 : 1200}>
      <PageHeader
        eyebrow={institutionalFocus ? "Institutional integration" : "Abraxas"}
        title="Launchpad"
        subtitle={
          institutionalFocus
            ? "Your application · sandbox setup · signed verification results"
            : "Set up an application, run a test, and check the proof it produces. Live access requires approval."
        }
      />

      <CustomerJourneyNav current="launchpad" applicationId={activeApp?.id}
        launchpadHref={activeApp ? `/developers/launchpad?app=${encodeURIComponent(activeApp.id)}` : "/developers/launchpad"} />
      <AbxInstitutionalWorkspaceShell className="abx-launchpad-operational-shell" aria-label="Launchpad workspace">
      <div className={showWorkspaceSignIn ? "abx-launchpad-operational abx-launchpad-operational--sign-in" : "abx-launchpad-operational"}>
        {workspace?.applications.length ? (
          <LaunchpadApplicationNav
            applications={workspace.applications}
            activeAppId={activeApp?.id ?? activeAppId}
            onSelect={(id) => {
              setActiveAppId(id);
              setError("");
            }}
          />
        ) : !showWorkspaceSignIn ? (
          <div className="abx-launchpad-nav abx-launchpad-nav--empty" aria-hidden />
        ) : null}

        <div
          ref={stagePanelRef}
          className="abx-launchpad-operational__center abx-launchpad-console-stage abx-launchpad-focused"
        >

      {!institutionalFocus && (authenticated || Boolean(workspace?.applications.length)) && (
        <>
          <LaunchpadFocusedStepNav
            activeStep={focusedMerchantStep as "verify" | "test_app" | "connect" | "test" | "go_live"}
            stages={journey?.stages}
            onNavigate={(target) => navigateToStage(target as WizardStep)}
          />
          <LaunchpadStageGuide
            activeStep={focusedMerchantStep as "verify" | "test_app" | "connect" | "test" | "go_live"}
            statusLine={journey?.statusLine}
            environmentLabel={journey?.environmentLabel ?? (productionActivated ? "Production" : "Sandbox")}
          />
        </>
      )}

      {showWorkspaceSignIn ? (
        <ContentCard title="Continue your workspace">
          <p style={bodyText}>
            Sign in to open the applications your organization has shared with you.
          </p>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "0.75rem" }}>
            {nativeAccountSignedIn ? (
              <Btn size="sm" disabled={accountResumeBusy} onClick={() => void signInWithAccount()}>
                Continue with Abraxas account
              </Btn>
            ) : (
              <Btn href={nativeAccountApplicationsHref()} size="sm">
                Sign in with your wallet
              </Btn>
            )}
          </div>
          {(showOneTimeClaim || !nativeAccountSignedIn) && (
            <>
              <p style={{ ...bodyText, fontSize: "0.72rem", color: "var(--text-muted)" }}>
                {showOneTimeClaim
                  ? "Link this application once with the sandbox key shown at provisioning. After membership is granted, your account can resume without the full secret."
                  : "You can also use a sandbox key."}
              </p>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder="abx_test_…"
                  aria-label="Sandbox API key"
                  style={inputStyle}
                />
                {showOneTimeClaim ? (
                  <Btn
                    size="sm"
                    disabled={accountResumeBusy || !apiKeyInput.trim()}
                    onClick={() => void claimMembershipAndResume()}
                  >
                    Link application &amp; resume
                  </Btn>
                ) : (
                  <Btn size="sm" disabled={!apiKeyInput.trim()} onClick={() => void signInWithKey()}>
                    Sign in with API key
                  </Btn>
                )}
              </div>
            </>
          )}
        </ContentCard>
      ) : (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem", flexWrap: "wrap", gap: "0.5rem" }}>
          <div style={{ fontFamily: FONT, fontSize: "0.78rem", color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: "0.5rem" }}>
            {workspace?.display_name ?? "Organization"}
            <EnvironmentBadge environment={workspace?.environment ?? "sandbox"} />
          </div>
          <Btn variant="ghost" size="sm" onClick={() => void signOut()}>Sign out</Btn>
        </div>
      )}

      {provisionState === "provisioning" && <p role="status">Creating your application…</p>}
      {provisionState === "retry" && workspace?.can_create_application && (
        <Btn size="sm" onClick={() => void provisionApplication()}>Retry application setup</Btn>
      )}
      {provisionState === "workspace" && <Btn size="sm" onClick={() => window.location.reload()}>Reload saved application</Btn>}
      {error && <p role="alert" style={{ color: "#ef4444", fontFamily: FONT, fontSize: "0.72rem" }}>{error}</p>}
      {error && !workspace && (
        <Btn size="sm" onClick={() => setWorkspaceAttempt((attempt) => attempt + 1)}>Retry workspace</Btn>
      )}
      {copyFeedback && !error && (
        <p role="status" style={{ color: "var(--accent)", fontFamily: FONT, fontSize: "0.72rem", marginBottom: "0.65rem" }}>
          {copyFeedback}
        </p>
      )}

      {institutionalFocus && activeApp && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.65rem",
            marginBottom: "0.85rem",
            padding: "0.65rem 0.85rem",
            borderRadius: 12,
            border: "1px solid var(--border)",
            background: "var(--surface-inset)",
          }}
        >
          <div>
            <p style={{ ...bodyText, margin: 0, fontSize: "0.68rem", fontWeight: 800, color: "var(--text-muted)" }}>
              Application
            </p>
            <p style={{ ...bodyText, margin: "0.15rem 0 0", fontWeight: 700, color: "var(--text-primary)" }}>
              {activeApp.display_name || activeApp.application_name}
            </p>
          </div>
          <EnvironmentBadge environment={productionActivated ? "production" : "sandbox"} />
        </div>
      )}

      {activeApp && !journey && (
        <ContentCard title={activeApp.display_name || activeApp.application_name}>
          <p style={bodyText}>Loading your integration progress…</p>
        </ContentCard>
      )}

      {activeApp && journey && !journeyEvidence && (
        <ContentCard title={activeApp.display_name || activeApp.application_name}>
          <p style={bodyText}>Loading your integration progress…</p>
        </ContentCard>
      )}

      {institutionalFocus && authenticated && (
        <>
          <InstitutionalTaskOnboardingPanel
            onboarding={institutionalTaskOnboarding}
            launchpad
            onStepSelect={selectInstitutionalTaskStep}
            onPrimaryAction={runInstitutionalPrimaryAction}
            primaryActionLabel={
              institutionalTaskOnboarding.steps.find((s) => s.id === institutionalTaskOnboarding.current_step_id)
                ?.action_label ?? "Continue"
            }
          />
          {institutionalBlocker && (
            <p role="status" style={{ ...bodyText, color: "#f59e0b", marginBottom: "0.75rem" }}>
              {institutionalBlocker.message}
            </p>
          )}
        </>
      )}

      {step === "verify" && (authenticated || Boolean(workspace?.applications.length)) && (
        <ContentCard id={launchpadStagePanelDomId("verify")} title={institutionalFocus ? "Choose verification" : "What do you need to verify?"}>
          {institutionalFocus ? (
            <>
              <InstitutionalVerificationRequirementsPanel
                embedded
                selectedPolicyTemplateId={policyTemplateId}
                launchpadHref={buildInstitutionalLaunchpadHref({
                  applicationId: activeApp?.id,
                  stage: "verify",
                })}
                showAdvancedLink
                onContinue={() => {
                  if (activeApp) {
                    navigateToStage("test_app");
                    return;
                  }
                  void provisionApplication();
                }}
                continueLabel={activeApp ? "Continue" : "Create test app"}
                continueDisabled={!activeApp && (provisionState !== "idle" || !workspace?.can_create_application || !applicationName.trim())}
              />
              {!activeApp && (
                <div style={{ marginTop: "0.85rem", display: "grid", gap: "0.65rem" }}>
                  <label style={labelStyle}>
                    Application name
                    <input value={applicationName} onChange={(e) => setApplicationName(e.target.value)} style={inputStyle} />
                  </label>
                  <label style={labelStyle}>
                    Display name
                    <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={applicationName || "Your business name"} style={inputStyle} />
                  </label>
                  <label style={labelStyle}>
                    Return URL after verification
                    <input value={returnUrl} onChange={(e) => setReturnUrl(e.target.value)} placeholder="https://your-site.example.com/verification-result" style={inputStyle} />
                  </label>
                </div>
              )}
            </>
          ) : (
            <>
          <p style={bodyText}>Choose one check for your app.</p>
          <div style={{ display: "grid", gap: "0.65rem" }}>
            {policiesForVerifyStep.map((policy) => (
              <EligibilityPolicyCard
                beginnerTile
                key={policy.id}
                title={policy.label}
                question={policy.user_explanation}
                partnerReceives={policy.partner_receives ?? policy.disclosed_result ?? "Eligibility result"}
                partnerDoesNotReceive={policy.partner_does_not_receive ?? []}
                technicalId={policy.id}
                packId={policy.id}
                catalogVersion={1}
                resultFamily={policy.disclosed_result}
                environment={
                  policy.production_suitability === "sandbox_only" ? "sandbox" : "available"
                }
                policyProductionEligible={policy.production_suitability !== "sandbox_only"}
                selected={policyTemplateId === policy.id}
                onSelect={() => setPolicyTemplateId(policy.id)}
                minimumAssurance={policy.minimum_assurance}
                receiptLifetimeHours={policy.receipt_lifetime_hours}
              />
            ))}
            <button
              type="button"
              onClick={() => setPolicyTemplateId(CUSTOM_LAUNCHPAD_POLICY_TEMPLATE_ID)}
              style={{
                textAlign: "left", padding: "0.75rem", borderRadius: 12,
                border: `1px solid ${policyTemplateId === CUSTOM_LAUNCHPAD_POLICY_TEMPLATE_ID ? "var(--accent)" : "var(--border)"}`,
                background: policyTemplateId === CUSTOM_LAUNCHPAD_POLICY_TEMPLATE_ID ? "rgba(99,102,241,0.08)" : "var(--surface)", cursor: "pointer",
              }}
            >
              <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: "0.82rem" }}>Constrained custom policy</div>
              <div style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-secondary)", marginTop: 4 }}>
                Use only when a catalog pack does not fit. Custom policies stay sandbox only and cannot run arbitrary partner code.
              </div>
            </button>
          </div>
          {policyTemplateId === CUSTOM_LAUNCHPAD_POLICY_TEMPLATE_ID && (
            <div style={{ marginTop: "0.85rem", padding: "0.85rem", border: "1px solid var(--border)", borderRadius: 12, background: "var(--surface-inset)" }}>
              <label style={labelStyle}>Policy name<input value={customPolicyName} onChange={(e) => setCustomPolicyName(e.target.value)} style={inputStyle} /></label>
              <label style={labelStyle}>What the holder sees<input value={customPolicyExplanation} onChange={(e) => setCustomPolicyExplanation(e.target.value)} style={inputStyle} /></label>
              <div style={{ ...labelStyle, marginBottom: "0.5rem" }}>Required proof</div>
              <div style={{ display: "grid", gap: "0.35rem", marginBottom: "0.75rem" }}>
                {CUSTOM_LAUNCHPAD_CLAIMS.map((claim) => (
                  <label key={claim.id} style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start", fontFamily: FONT, fontSize: "0.74rem", color: "var(--text-secondary)" }}>
                    <input type="checkbox" checked={customClaimIds.includes(claim.id)} onChange={(e) => setCustomClaimIds((current) => e.target.checked ? [...current, claim.id] : current.filter((id) => id !== claim.id))} />
                    <span><strong style={{ color: "var(--text-primary)" }}>{claim.label}</strong> · {claim.description}</span>
                  </label>
                ))}
              </div>
              <div style={{ display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
                <label style={{ ...labelStyle, flex: "1 1 130px" }}>Minimum assurance<select value={customAssurance} onChange={(e) => setCustomAssurance(e.target.value)} style={inputStyle}>{["L0", "L1", "L2", "L3", "L4"].map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
                <label style={{ ...labelStyle, flex: "1 1 130px" }}>Receipt hours<input type="number" min="1" max="168" value={customReceiptHours} onChange={(e) => setCustomReceiptHours(e.target.value)} style={inputStyle} /></label>
              </div>
            </div>
          )}
          {policyTemplateId === "sandbox_institutional_protocol_access" && !institutionalFocus && (
            <details style={{ marginTop: "0.75rem" }}>
              <summary style={{ fontFamily: FONT, fontSize: "0.72rem", fontWeight: 700, cursor: "pointer" }}>
                Technical details
              </summary>
              <p style={{ ...bodyText, marginTop: "0.55rem" }}>
                {SANDBOX_INSTITUTIONAL_PROTOCOL_ACCESS_SEQUENCE.join(" → ")}. Sandbox-only; not live KYB or production authorization.
              </p>
            </details>
          )}
          {!activeApp && (
            <>
              <label style={labelStyle}>
                What should we call this application?
                <input value={applicationName} onChange={(e) => setApplicationName(e.target.value)} style={inputStyle} />
              </label>
              <label style={labelStyle}>
                Display name
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={applicationName || "Your business name"} style={inputStyle} />
              </label>
              <label style={labelStyle}>
                Where should customers return after verification?
                <input value={returnUrl} onChange={(e) => setReturnUrl(e.target.value)} placeholder="https://your-site.example.com/verification-result" style={inputStyle} />
              </label>
              {workspace?.can_create_application ? (
                <Btn size="sm" disabled={provisionState !== "idle"} onClick={() => void provisionApplication()}>Create test app</Btn>
              ) : <p role="status">Ask an organization owner or administrator to create the application.</p>}
            </>
          )}
          {activeApp && (
            <div style={{ marginTop: "0.75rem" }}>
              <Btn size="sm" onClick={() => navigateToStage("test_app")}>Continue</Btn>
            </div>
          )}
            </>
          )}
        </ContentCard>
      )}

      {step === "test_app" && (
        <ContentCard id={launchpadStagePanelDomId("test_app")} title="Your private verification test environment">
          {activeApp ? (
            <>
              <p style={bodyText}>
                Your sandbox application is active. Copy credentials once, confirm where customers return after verification, then connect your website.
              </p>
              {revealedKey ? (
                <div style={{ marginBottom: "0.75rem" }}>
                  <p style={bodyText}>
                    <strong>This is a secret.</strong> Copy your sandbox API key now and store it server-side only. It will not be shown again. Never put API keys in browser code or client bundles.
                  </p>
                  <pre style={codeBlockStyle} translate="no" className="notranslate">{revealedKey}</pre>
                  <Btn size="sm" onClick={() => copyText(revealedKey)}>Copy API key</Btn>
                  {copyFeedback && <span style={{ marginLeft: 8, fontFamily: FONT, fontSize: "0.72rem" }} role="status">{copyFeedback}</span>}
                </div>
              ) : (
                <p style={bodyText}>Sandbox credential prefix: <code style={{ fontFamily: MONO }}>{activeApp.key_prefix ?? "abx_test_…"}</code></p>
              )}
              <p style={bodyText}>Return destination after verification</p>
              <div style={{ display: "grid", gap: "0.45rem", marginBottom: "0.85rem" }}>
                {activeApp.allowed_return_urls.map((url) => (
                  <div key={url} style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap", padding: "0.6rem", border: "1px solid var(--border)", borderRadius: 10 }}>
                    <code style={{ ...bodyText, margin: 0, flex: "1 1 260px", fontFamily: MONO, fontSize: "0.68rem", overflowWrap: "anywhere" }}>{url}</code>
                    <Btn size="sm" variant="ghost" onClick={() => void removeReturnUrl(url)} disabled={activeApp.allowed_return_urls.length <= 1}>Remove</Btn>
                  </div>
                ))}
              </div>
              <label style={labelStyle}>
                Add return URL
                <input value={newReturnUrl} onChange={(e) => setNewReturnUrl(e.target.value)} placeholder="https://your-app.example.com/verification-result" style={inputStyle} />
              </label>
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                <Btn size="sm" onClick={() => void addReturnUrl()}>Add return URL</Btn>
                <Btn size="sm" onClick={() => navigateToStage("connect")}>Connect website</Btn>
              </div>
            </>
          ) : (
            <>
              <p style={bodyText}>Choose a verification requirement first, then Abraxas creates your private sandbox application.</p>
              <Btn size="sm" onClick={() => setStep("verify")}>Choose verification</Btn>
            </>
          )}
        </ContentCard>
      )}

      {step === "connect" && activeApp && (
        <div id={launchpadStagePanelDomId("connect")} ref={stagePanelRef}>
          <PartnerLaunchpadConnectPanel
            applicationId={activeApp.id}
            appName={activeApp.display_name || activeApp.application_name}
            onIntegrationFilesGenerated={() => void refreshMerchantJourney()}
          />
        </div>
      )}

      {step === "test" && activeApp && (
        journey?.testAvailable ? (
          <>
            {journey.hostedSandboxVerificationReady && !journey.integrationFilesReady && (
              <ContentCard title="Hosted sandbox verification">
                <p style={bodyText}>
                  Your application already has an approved return URL and bound policy. Create a fresh hosted wallet-control request here — real Phantom signing and sharing consent still apply. Merchant integration files are only required when you embed Abraxas on your own website.
                </p>
                {workspace?.partner_id ? (
                  <PartnerFlowRequestPanel
                    applicationId={activeApp.id}
                    partnerId={workspace.partner_id}
                  />
                ) : (
                  <p role="status" style={{ ...bodyText, color: "#f59e0b" }}>
                    Partner session is not ready. Refresh Launchpad or sign in again before creating a hosted verification handoff.
                  </p>
                )}
              </ContentCard>
            )}
            <PartnerSovereignTrustExecutionPanel key={activeApp.id} applicationId={activeApp.id} partnerId={workspace?.partner_id} />
            <ContentCard title="Run a customer verification">
              <p style={bodyText}>
                Confirm the customer experience works end to end. You should receive the eligibility result on your server, not date of birth, documents, or identity images.
              </p>
              <PartnerSandboxTestConsolePanel
                applicationId={activeApp.id}
                onRequestReview={() => setStep("go_live")}
              />
            </ContentCard>
            <ContentCard title="Run test verification">
              <p style={bodyText}>
                Use the integration test harness to check your sandbox callback and signed test receipt. For portable independent verification, complete an authorized Partner Flow execution and use its issuer decision receipt.
              </p>
              <div style={{ display: "grid", gap: "0.4rem", marginBottom: "0.75rem" }}>
                {LAUNCHPAD_TEST_SCENARIOS.slice(0, 3).map((scenario) => (
                  <button key={scenario.id} type="button" onClick={() => void runScenario(scenario.id)} style={scenarioButtonStyle}>
                    <span style={{ fontWeight: 700 }}>{scenario.label}</span>
                    <span style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>{scenario.description}</span>
                  </button>
                ))}
              </div>
              {testResult && (
                <pre style={codeBlockStyle} aria-live="polite">{JSON.stringify(testResult, null, 2)}</pre>
              )}
              {journey.testPassed && (
                <p style={{ ...bodyText, color: "#10B981", fontWeight: 700 }}>
                  Test passed. Prepare to go live when your production checklist is complete.
                </p>
              )}
              <Btn size="sm" onClick={() => setStep("go_live")}>Prepare to go live</Btn>
            </ContentCard>
          </>
        ) : (
          <ContentCard title="Set up integration files first">
            <p style={bodyText}>
              Generate platform-specific integration files and deploy them to your website before running a test verification. The guided flow prevents test actions that cannot succeed yet.
            </p>
            <Btn size="sm" onClick={() => navigateToStage("connect")}>Connect website</Btn>
          </ContentCard>
        )
      )}

      {step === "go_live" && activeApp && (
        <>
          <ContentCard title="Prepare to go live">
            <p style={bodyText}>
              Production stays fail-closed until Abraxas reviews your integration. Complete the checklist below, then request production access.
            </p>
            <ul style={{ ...bodyText, paddingLeft: "1.1rem", marginBottom: "0.85rem" }}>
              {(journey?.goLiveChecklist ?? []).map((item) => (
                <li key={item.id} style={{ color: item.complete ? "#10B981" : "var(--text-secondary)" }}>
                  {item.complete ? "✓ " : "○ "}{item.label}
                </li>
              ))}
            </ul>
          </ContentCard>
          <PartnerBindingProductionPanel applicationId={activeApp.id} />
          <PartnerIntegrationHandoffPanel applicationId={activeApp.id} />
          <PartnerGoLiveReadinessPanel
            applicationId={activeApp.id}
            onChanged={() => {
              void refreshWorkspace();
              void refreshIntegrationHealth();
            }}
          />
          <ContentCard title="Request production access">
            <p style={bodyText}>
              Reviewers expect an HTTPS return URL on a domain you control. Localhost stays sandbox-only. This step does not automatically activate production.
            </p>
            {!productionCallbackReady && (
              <p style={{ ...bodyText, color: "#f59e0b" }}>
                Add an HTTPS return URL in your test app settings first.
              </p>
            )}
            {productionCallbackReady && !productionDomainVerified && (
              <div style={{ marginTop: "0.75rem", padding: "0.8rem", border: "1px solid var(--border)", borderRadius: 10 }}>
                <p style={bodyText}>Prove you control <code style={{ fontFamily: MONO }}>{new URL(productionCallback!).hostname}</code>.</p>
                {!domainChallenge ? (
                  <Btn size="sm" onClick={() => void createDomainChallenge()}>Create DNS challenge</Btn>
                ) : (
                  <>
                    <p style={{ ...bodyText, marginTop: "0.7rem" }}>Create this DNS TXT record:</p>
                    <pre style={codeBlockStyle}>{domainChallenge.record_name}{"\n"}{domainChallenge.record_value}</pre>
                    <Btn size="sm" onClick={() => void verifyDomainChallenge()}>Check DNS record</Btn>
                  </>
                )}
              </div>
            )}
            {productionDomainVerified && (
              <p style={{ ...bodyText, color: "#10B981" }}>Domain verified. Request production access when the checklist is complete.</p>
            )}
            <div style={{ marginTop: "0.75rem" }}>
              <Btn
                size="sm"
                onClick={() => void requestProduction()}
                disabled={!productionCallbackReady || !productionDomainVerified}
              >
                {GO_LIVE_REVIEW_ENTRY}
              </Btn>
            </div>
            {revealedProductionKey && (
              <div style={{ marginTop: "0.85rem" }}>
                <p style={bodyText}>A reviewer already issued a production key for this app. Copy it only if it was just revealed to you.</p>
                <pre style={codeBlockStyle} translate="no" className="notranslate">{revealedProductionKey}</pre>
                <Btn size="sm" variant="secondary" onClick={() => copyText(revealedProductionKey)}>Copy production API key</Btn>
              </div>
            )}
          </ContentCard>
        </>
      )}

      {!institutionalFocus && journey && (
        <LaunchpadStageFooter
          activeStep={focusedMerchantStep as "verify" | "test_app" | "connect" | "test" | "go_live"}
          onBack={() => goToAdjacentLaunchpadStep("back")}
          onContinue={() => {
            if (
              journey.primaryAction.enabled
              && focusedMerchantStep === journey.currentStage
              && journey.primaryAction.stage
            ) {
              navigateToStage(journey.primaryAction.stage as WizardStep);
              return;
            }
            goToAdjacentLaunchpadStep("forward");
          }}
          continueLabel={
            journey.primaryAction.enabled && focusedMerchantStep === journey.currentStage
              ? `${journey.primaryAction.label} →`
              : undefined
          }
          continueDisabled={
            focusedMerchantStep === journey.currentStage && !journey.primaryAction.enabled
          }
          showContinue={Boolean(authenticated || workspace?.applications.length)}
        />
      )}

      {institutionalFocus && activeApp && (
        <InstitutionalLaunchpadOperationsPanel
          activation={institutionalActivation}
          activity={activity}
        />
      )}

      {activeApp && activeApp.policy_template_id === "sandbox_institutional_protocol_access" && !institutionalFocus && (
        <>
          <InstitutionalSandboxFirstVerificationCard
            applicationId={activeApp.id}
            journey={journey}
            onNavigate={(stage) => navigateToStage(stage)}
          />
          <ContentCard title="Integration workspace">
            <p style={bodyText}>View receipts, SDK delivery, and trust pins.</p>
            <Btn
              href={`/developers/institutional-integration?application=${encodeURIComponent(activeApp.id)}`}
              size="sm"
              variant="secondary"
              style={{ marginTop: "0.65rem" }}
            >
              Open workspace
            </Btn>
          </ContentCard>
        </>
      )}

      {activeApp && institutionalFocus && (
        <details style={{ marginTop: "0.85rem" }}>
          <summary style={{ fontFamily: FONT, fontSize: "0.78rem", fontWeight: 700, cursor: "pointer" }}>
            Advanced details
          </summary>
          <div style={{ marginTop: "0.75rem", display: "grid", gap: "0.85rem" }}>
            <InstitutionalSandboxFirstVerificationCard
              applicationId={activeApp.id}
              journey={journey}
              onNavigate={(stage) => navigateToStage(stage)}
            />
          </div>
        </details>
      )}

      {activeApp && (
        <ContentCard title={institutionalFocus ? "Advanced configuration" : "Developer details"}>
          <p style={bodyText}>
            Advanced configuration, bindings, webhooks, harness scenarios, and integration observability live here. The guided journey above stays merchant-focused.
          </p>
          <Btn size="sm" variant="secondary" onClick={() => setShowAdvancedOptions((current) => !current)}>
            {showAdvancedOptions
              ? (institutionalFocus ? "Hide advanced configuration" : "Hide developer details")
              : (institutionalFocus ? "Show advanced configuration" : "Show developer details")}
          </Btn>
          {showAdvancedOptions && (
            <div style={{ marginTop: "0.85rem", display: "grid", gap: "0.85rem" }}>
              {journey?.testPassed && (
                <PartnerApplicationPoliciesPanel
                  applicationId={activeApp.id}
                  websiteConnected={journey.connectComplete}
                  integrationFilesReady={journey.integrationFilesReady}
                  hostedSandboxVerificationReady={journey.hostedSandboxVerificationReady}
                  onNavigate={(s) => navigateToStage(mapLegacyLaunchpadStep(s) as WizardStep)}
                />
              )}
              <div id="policy-proposal">
                <PolicyProposalForm />
              </div>
              <PartnerFlowRequestPanel
                applicationId={activeApp.id}
                partnerId={workspace?.partner_id ?? ""}
              />
              <PolicyVersionPlannerPanel applicationId={activeApp.id} />
              <NetworkReadinessPanel applicationId={activeApp.id} />
              <OnchainGateDeploymentPanel applicationId={activeApp.id} />
              <TestnetGateDeploymentKitCard planned />
              <OnchainVerifierConformanceCard verifiedSandbox />
              <PartnerStarterKitPanel applicationId={activeApp.id} />
              <PartnerActionControlPlanePanel applicationId={activeApp.id} />
              <PartnerSandboxReadinessPanel
                applicationId={activeApp.id}
                onChanged={() => {
                  void refreshWorkspace();
                  void refreshIntegrationHealth();
                }}
              />
              <CircleSettlementLaunchpadPanel applicationId={activeApp.id} />
              {docs && (
                <ContentCard title="Integration kit examples">
                  <p style={bodyText}>Hosted verification URL</p>
                  <pre style={codeBlockStyle}>{docs.hosted_link}</pre>
                  <p style={bodyText}>Next.js route handler</p>
                  <pre style={codeBlockStyle}>{docs.typescript_verification_example}</pre>
                  <p style={bodyText}>
                    <Link href="/docs/partner-flow" className="abx-brand-text-link">Partner Flow docs</Link>
                    {" · "}
                    <Link href="/docs/policy-packs" className="abx-brand-text-link">Policy packs</Link>
                  </p>
                </ContentCard>
              )}
              <ContentCard title="Integration test harness">
                <div style={{ display: "grid", gap: "0.4rem", marginBottom: "0.75rem" }}>
                  {LAUNCHPAD_TEST_SCENARIOS.map((scenario) => (
                    <button key={scenario.id} type="button" onClick={() => void runScenario(scenario.id)} style={scenarioButtonStyle}>
                      <span style={{ fontWeight: 700 }}>{scenario.label}</span>
                      <span style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>{scenario.description}</span>
                    </button>
                  ))}
                </div>
                {testResult && (
                  <pre style={codeBlockStyle} aria-live="polite">{JSON.stringify(testResult, null, 2)}</pre>
                )}
              </ContentCard>
              {activity.length > 0 && (
                <ContentCard title="Recent activity">
                  <ul style={{ margin: 0, paddingLeft: "1.1rem", fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-secondary)" }}>
                    {activity.slice(0, 12).map((event) => (
                      <li key={event.id} style={{ marginBottom: 4 }}>
                        {humanIntegrationEventLabel(event.event_type)} · {event.public_code ?? "N/A"} · {new Date(event.created_at).toLocaleString()}
                      </li>
                    ))}
                  </ul>
                </ContentCard>
              )}
              <PolicyChangeControlLaunchpadSlot
                available={pccUiAvailable}
                applicationId={activeApp.id}
                onChanged={() => {
                  void refreshWorkspace();
                  void refreshIntegrationHealth();
                }}
              />
              <PartnerUniversalReadinessPanel applicationId={activeApp.id} />
              <PartnerIntegrationHealthPanel applicationId={activeApp.id} />
              <PartnerIntegrationPerformancePanel applicationId={activeApp.id} />
              <PartnerPilotProgressPanel applicationId={activeApp.id} />
              <PartnerWebhookDeliveryHealthPanel applicationId={activeApp.id} />
              <PartnerEventDeliveryPanel applicationId={activeApp.id} />
              {integrationHealth && (
                <ContentCard title="Integration health">
                  <div style={{ display: "grid", gap: "0.45rem" }}>
                    {healthChecks.map((check) => {
                      const color = check.status === "pass" ? "#10B981" : check.status === "action_required" ? "#f59e0b" : "#ef4444";
                      return <div key={check.id} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "0.65rem" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", fontFamily: FONT, fontSize: "0.74rem", fontWeight: 700 }}>
                          <span>{check.label}</span><span style={{ color }}>{check.status.replace(/_/g, " ")}</span>
                        </div>
                        <p style={{ ...bodyText, margin: "0.3rem 0 0" }}>{check.detail}</p>
                      </div>;
                    })}
                  </div>
                  <Btn size="sm" variant="secondary" onClick={() => void refreshIntegrationHealth()}>Refresh health</Btn>
                </ContentCard>
              )}
            </div>
          )}
        </ContentCard>
      )}

        </div>

        {!showWorkspaceSignIn && (
          <LaunchpadOperationalInspector
            applicationId={activeApp?.id ?? null}
            activity={activity}
            operationsItems={launchpadOperationsItems}
            showOperationalLifecycle={!institutionalFocus}
          />
        )}
      </div>
      </AbxInstitutionalWorkspaceShell>
    </RedesignPage>
  );
}

const bodyText: React.CSSProperties = {
  fontFamily: FONT,
  fontSize: "0.78rem",
  color: "var(--text-secondary)",
  lineHeight: 1.65,
  margin: "0 0 0.75rem",
};

const labelStyle: React.CSSProperties = {
  display: "grid",
  gap: "0.35rem",
  fontFamily: FONT,
  fontSize: "0.72rem",
  fontWeight: 700,
  marginBottom: "0.65rem",
};

const inputStyle: React.CSSProperties = {
  fontFamily: MONO,
  fontSize: "0.72rem",
  padding: "0.55rem 0.65rem",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--surface-inset)",
  color: "var(--text-primary)",
  minWidth: 0,
  flex: 1,
};

const codeBlockStyle: React.CSSProperties = {
  fontFamily: MONO,
  fontSize: "0.62rem",
  lineHeight: 1.55,
  padding: "0.85rem",
  borderRadius: 10,
  overflow: "auto",
  background: "var(--surface-inset)",
  border: "1px solid var(--border)",
  color: "var(--text-secondary)",
};

const scenarioButtonStyle: React.CSSProperties = {
  display: "grid",
  gap: 2,
  textAlign: "left",
  padding: "0.65rem 0.75rem",
  borderRadius: 10,
  border: "1px solid var(--border)",
  background: "var(--surface)",
  cursor: "pointer",
  fontFamily: FONT,
  fontSize: "0.75rem",
};

function stepPillStyle(
  active: boolean,
  complete?: boolean,
  blocked?: boolean,
  disabled?: boolean,
): React.CSSProperties {
  const border = blocked
    ? "rgba(239,68,68,0.45)"
    : complete
      ? "rgba(16,185,129,0.45)"
      : active
        ? "var(--accent)"
        : "var(--border)";
  const background = blocked
    ? "rgba(239,68,68,0.08)"
    : complete
      ? "rgba(16,185,129,0.08)"
      : active
        ? "rgba(99,102,241,0.12)"
        : "var(--surface)";
  const color = blocked
    ? "#EF4444"
    : complete
      ? "#10B981"
      : active
        ? "var(--accent)"
        : "var(--text-secondary)";

  return {
    fontFamily: FONT,
    fontSize: "0.68rem",
    fontWeight: 700,
    padding: "0.35rem 0.65rem",
    borderRadius: 999,
    border: `1px solid ${border}`,
    background,
    color,
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.55 : 1,
  };
}

function badgeStyle(color: string): React.CSSProperties {
  return {
    marginLeft: 8,
    fontSize: "0.58rem",
    fontWeight: 700,
    padding: "0.15rem 0.45rem",
    borderRadius: 999,
    background: `${color}18`,
    color,
  };
}
