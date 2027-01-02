"use client";

import Link from "next/link";
import { CustomerJourneyNav } from "@/components/account/CustomerJourneyNav";
import { Suspense, useCallback, useEffect, useState, type ComponentProps } from "react";
import { useSearchParams } from "next/navigation";
import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader, ContentCard } from "@/components/redesign/RedesignContent";
import { Btn } from "@/components/redesign/ui";
import { PartnerLaunchpadSessionPanel } from "@/components/account/PartnerLaunchpadSessionPanel";
import { NativeAccountSolanaPanel } from "@/components/account/NativeAccountSolanaPanel";
import { RecoveryReviewPanel } from "@/components/account/RecoveryReviewPanel";
import {
  ACCOUNT_APPLICATIONS_SUBHEAD,
  ACCOUNT_APPLICATIONS_TITLE,
  ACCOUNT_HUB_EYEBROW,
} from "@/lib/account/accountHubCopy";
import { useAccountOverview, ACCOUNT_OVERVIEW_QUERY_KEY } from "@/lib/hooks/useAccountOverview";
import { useQueryClient } from "@tanstack/react-query";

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

  const account = !isError && overview?.native_account.authenticated ? overview.native_account : undefined;
  const partnerActive = !isError && overview?.partner_console.authenticated === true;

  useEffect(() => {
    if (isPending || isError || account || typeof window === "undefined") return;
    if (window.location.hash !== `#${NATIVE_ACCOUNT_SIGN_IN_SECTION_ID}`) return;
    scrollToNativeAccountSignInSection();
    dispatchOpenNativeAccountSignIn({ reason: "page_hash" });
  }, [account, isError, isPending]);

  const onSessionChange = useCallback(
    () => {
      setCheckingOrganization(true);
      void qc.invalidateQueries({ queryKey: [ACCOUNT_OVERVIEW_QUERY_KEY] }).finally(() => setCheckingOrganization(false));
    },
    [qc],
  );

  return (
    <RedesignPage hidePrimaryAction accent="developer" maxWidth={760}>
      <PageHeader
        eyebrow={ACCOUNT_HUB_EYEBROW}
        title={ACCOUNT_APPLICATIONS_TITLE}
        subtitle={ACCOUNT_APPLICATIONS_SUBHEAD}
      />
      <Suspense fallback={<CustomerJourneyNav current="applications" />}>
        <ApplicationsJourneyNav />
      </Suspense>

      {isPending ? <p role="status">Loading applications…</p> : isError ? (
        <ContentCard title="We couldn’t load your applications">
          <Btn onClick={() => void refetch()} size="sm">Try again</Btn>
        </ContentCard>
      ) : (
        <>
          {!account && (
            <ContentCard id={NATIVE_ACCOUNT_SIGN_IN_SECTION_ID} title="Sign in to see your applications">
              <NativeAccountSolanaPanel applicationsHub hideIntro onSuccess={() => void refetch()} />
            </ContentCard>
          )}
          {account && (
            <>
              <Suspense fallback={null}><OrganizationSignInReturn /></Suspense>
              <p><Link href="/account/settings">Account settings</Link></p>
            </>
          )}
          {account && !partnerActive && account.partner_memberships.length === 0 && (
            <ContentCard title="No applications yet">
              <p>Create a sandbox application to try an approval and see the proof it creates.</p>
              <Btn href="/#build-with-abraxas" size="sm">Create application</Btn>
            </ContentCard>
          )}
          {(account || partnerActive) && (
            <section id="workspace-applications" aria-label="Your applications">
              {checkingOrganization ? <p role="status">Checking access…</p> : (
                <Suspense fallback={<p role="status">Loading applications…</p>}>
                  <RecoveryAwareLaunchpadPanel
                    signedIn={partnerActive}
                    partnerId={overview?.partner_console.partner_id}
                    environment={overview?.partner_console.environment}
                    membershipRole={overview?.partner_console.membership_role}
                    onSessionChange={onSessionChange}
                    singlePageSignInFlow
                    showInstitutionalShortcuts={false}
                    linkedMemberships={account?.partner_memberships ?? []}
                  />
                </Suspense>
              )}
            </section>
          )}
          {account?.account_id && <RecoveryReviewPanel key={account.account_id} />}
        </>
      )}
    </RedesignPage>
  );
}
