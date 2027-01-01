"use client";

import { Suspense, useCallback, useEffect, useState, type ComponentProps } from "react";
import { useSearchParams } from "next/navigation";
import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader, ContentCard } from "@/components/redesign/RedesignContent";
import { Btn } from "@/components/redesign/ui";
import { PartnerLaunchpadSessionPanel } from "@/components/account/PartnerLaunchpadSessionPanel";
import { NativeAccountSolanaPanel } from "@/components/account/NativeAccountSolanaPanel";
import { RecoveryReviewPanel } from "@/components/account/RecoveryReviewPanel";
import { CustomerJourneyNav } from "@/components/account/CustomerJourneyNav";
import { CustomerWorkspaceSummary } from "@/components/account/CustomerWorkspaceSummary";
import { AccountSessionsNotice } from "@/components/account/AccountSessionsNotice";
import {
  ACCOUNT_APPLICATIONS_SUBHEAD,
  ACCOUNT_APPLICATIONS_TITLE,
  ACCOUNT_HUB_EYEBROW,
} from "@/lib/account/accountHubCopy";
import { useAccountOverview, ACCOUNT_OVERVIEW_QUERY_KEY } from "@/lib/hooks/useAccountOverview";
import { useQueryClient } from "@tanstack/react-query";
import { INSTITUTIONAL_INTEGRATION_WORKSPACE_HREF } from "@/lib/partner/launchpad/institutionalActivationEntry";
import { InstitutionalDeveloperJourneyNav } from "@/components/developers/InstitutionalDeveloperJourneyNav";
import {
  dispatchOpenNativeAccountSignIn,
  NATIVE_ACCOUNT_SIGN_IN_SECTION_ID,
  scrollToNativeAccountSignInSection,
} from "@/lib/account/nativeAccountSignInEntry";

const APPLICATION_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PARTNER_ID = /^[a-z0-9][a-z0-9_-]{0,127}$/i;

function RecoveryAwareLaunchpadPanel(props: ComponentProps<typeof PartnerLaunchpadSessionPanel>) {
  const search = useSearchParams();
  const applications = search?.getAll("recover_application") ?? [];
  const partners = search?.getAll("recover_partner") ?? [];
  const application = applications[0]?.trim() ?? "";
  const partner = partners[0]?.trim() ?? "";
  const valid = applications.length === 1 && partners.length === 1
    && APPLICATION_ID.test(application) && PARTNER_ID.test(partner);
  const applicationId = valid ? application.toLowerCase() : undefined;
  const partnerId = valid ? partner : undefined;
  const requestedOrganization = search?.get("organization");
  const memberships = props.linkedMemberships ?? [];
  const preferred = memberships.find(membership => membership.partner_id === requestedOrganization);
  const linkedMemberships = preferred
    ? [preferred, ...memberships.filter(membership => membership !== preferred)]
    : memberships;

  return (
    <PartnerLaunchpadSessionPanel
      key={applicationId && partnerId ? applicationId + ":" + partnerId : "no-recovery-link"}
      {...props}
      linkedMemberships={linkedMemberships}
      recoveryApplicationId={applicationId}
      recoveryPartnerId={partnerId}
    />
  );
}

function OrganizationSignInReturn() {
  const search = useSearchParams();
  if (search.get("return_to") !== "organizations") return null;
  return <Btn href="/account/organizations#organization-team" size="sm">Return to your organizations</Btn>;
}

function ApplicationsJourneyNav() {
  const search = useSearchParams();
  const application = search?.get("application")?.trim()
    || search?.get("receipt_application")?.trim()
    || search?.get("app")?.trim()
    || "";
  const applicationId = APPLICATION_ID.test(application) ? application.toLowerCase() : undefined;
  return <CustomerJourneyNav current="applications" applicationId={applicationId} />;
}

export default function AccountApplicationsPage() {
  const qc = useQueryClient();
  const { data: overview, isPending, isError, refetch } = useAccountOverview({ enabled: true });
  const [checkingOrganization, setCheckingOrganization] = useState(false);

  const partnerActive = !isError && overview?.partner_console.authenticated === true;

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== `#${NATIVE_ACCOUNT_SIGN_IN_SECTION_ID}`) return;
    scrollToNativeAccountSignInSection();
    dispatchOpenNativeAccountSignIn({ reason: "page_hash" });
  }, []);

  const onSessionChange = useCallback(
    () => {
      setCheckingOrganization(true);
      void qc.invalidateQueries({ queryKey: [ACCOUNT_OVERVIEW_QUERY_KEY] }).finally(() => setCheckingOrganization(false));
    },
    [qc],
  );

  return (
    <RedesignPage accent="developer" maxWidth={760}>
      <PageHeader
        eyebrow={ACCOUNT_HUB_EYEBROW}
        title={ACCOUNT_APPLICATIONS_TITLE}
        subtitle={ACCOUNT_APPLICATIONS_SUBHEAD}
      />
      <Suspense fallback={<CustomerJourneyNav current="applications" />}>
        <ApplicationsJourneyNav />
      </Suspense>

      <ContentCard id={NATIVE_ACCOUNT_SIGN_IN_SECTION_ID} title="Your Abraxas account">
        <p style={{ margin: "0 0 0.75rem", fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.6 }}>
          Sign in with your wallet to create a sandbox or open applications your organization has shared with you.
        </p>
        <NativeAccountSolanaPanel applicationsHub onSuccess={() => void refetch()} />
        {overview?.native_account.authenticated && overview.native_account.account_id && !isError && (
          <Suspense fallback={null}><OrganizationSignInReturn /></Suspense>
        )}
      </ContentCard>

      {isPending && <p role="status">Checking your application access…</p>}
      {isError && (
        <ContentCard title="We couldn’t check your application access">
          <Btn onClick={() => void refetch()} size="sm">Try again</Btn>
        </ContentCard>
      )}
      {overview?.native_account.account_id && !partnerActive &&
        overview.native_account.partner_memberships.length === 0 && (
          <ContentCard title="Create your first sandbox">
            <p>A sandbox lets you test with a sample application before connecting a live service.</p>
            <Btn href="/#build-with-abraxas" size="sm">Create a sandbox</Btn>
          </ContentCard>
        )}

      {!isError && overview?.native_account.account_id && (
        <CustomerWorkspaceSummary
          account={overview.native_account}
          activePartner={overview.partner_console.authenticated ? overview.partner_console.partner_id : null}
        />
      )}

      <ContentCard id="workspace-applications" title="Open an application in Launchpad">
        {checkingOrganization ? <p role="status">Checking your organization access…</p> : (
        <Suspense fallback={<p role="status">Loading application access…</p>}>
          <RecoveryAwareLaunchpadPanel
            signedIn={partnerActive}
            partnerId={overview?.partner_console.partner_id}
            environment={overview?.partner_console.environment}
            membershipRole={overview?.partner_console.membership_role}
            onSessionChange={onSessionChange}
            singlePageSignInFlow
            linkedMemberships={overview?.native_account?.partner_memberships ?? []}
          />
        </Suspense>
        )}
      </ContentCard>

      {overview?.native_account.account_id && <RecoveryReviewPanel key={overview.native_account.account_id} />}

      <details>
        <summary>Developer and institutional resources</summary>
        <AccountSessionsNotice />
        <ContentCard title="Developer resources">
        <p style={{ fontSize: "0.78rem", color: "var(--text-secondary)", lineHeight: 1.6, marginTop: 0 }}>
          After your operator session is attached, continue verify → connect → test in Launchpad or the integration workspace.
        </p>
        <InstitutionalDeveloperJourneyNav title="Six-step journey" currentStepId="understand_product" />
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginTop: "0.75rem" }}>
          <Btn href="/developers/launchpad" size="sm">
            Partner Launchpad
          </Btn>
          <Btn href={INSTITUTIONAL_INTEGRATION_WORKSPACE_HREF} variant="secondary" size="sm">
            Integration workspace
          </Btn>
          <Btn href="/developers/integration-studio" variant="ghost" size="sm">
            Integration Studio
          </Btn>
          <Btn href="/pricing" variant="ghost" size="sm">
            Plans & pricing
          </Btn>
          <Btn href="/account" variant="ghost" size="sm">
            Back to account
          </Btn>
        </div>
      </ContentCard>
      </details>
    </RedesignPage>
  );
}
