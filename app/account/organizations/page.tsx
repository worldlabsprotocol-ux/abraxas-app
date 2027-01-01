"use client";

import Link from "next/link";
import { customerApplicationsHref } from "@/lib/account/customerApplicationsHref";
import { useQueryClient } from "@tanstack/react-query";
import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader, ContentCard } from "@/components/redesign/RedesignContent";
import { Btn } from "@/components/redesign/ui";
import { CustomerJourneyNav } from "@/components/account/CustomerJourneyNav";
import { OrganizationTeamPanel } from "@/components/account/OrganizationTeamPanel";
import { useAccountOverview } from "@/lib/hooks/useAccountOverview";
import { nativeAccountApplicationsHref } from "@/lib/account/nativeAccountSignInEntry";

export default function AccountOrganizationsPage() {
  const queryClient = useQueryClient();
  const { data, isPending, isError, refetch } = useAccountOverview();
  const account = data?.native_account;
  const memberships = account?.partner_memberships ?? [];

  return (
    <RedesignPage accent="developer" maxWidth={760}>
      <PageHeader
        eyebrow="Account"
        title="Organizations"
        subtitle="See who shares access with you, respond to invitations, and manage your team if you have permission."
      />

      <CustomerJourneyNav current="organizations" />

      {isPending ? (
        <p role="status">Loading your organizations…</p>
      ) : isError ? (
        <ContentCard title="We couldn’t load your organizations">
          <Btn onClick={() => void refetch()} size="sm">Try again</Btn>
        </ContentCard>
      ) : !account?.account_id ? (
        <ContentCard title="Sign in to see your organizations">
          <p>Use the wallet connected to your Abraxas account to see your memberships and invitations.</p>
          <Btn href={nativeAccountApplicationsHref("organizations")} size="sm">Sign in with your wallet</Btn>
        </ContentCard>
      ) : (
        <>
          <ContentCard title="Your memberships">
            {memberships.length ? (
              <>
                <ul>
                  {memberships.map(({ partner_id, role }) => (
                    <li key={partner_id} style={{ overflowWrap: "anywhere" }}>
                      <span className="notranslate" translate="no">{partner_id}</span> · {role}
                      {data.partner_console.authenticated && data.partner_console.partner_id === partner_id
                        ? " · Current workspace" : ""}
                      <div><Link href={customerApplicationsHref({ organization: partner_id })} className="abx-brand-text-link">Open this organization’s applications</Link></div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <>
                <p>You can accept a team invitation below, create a sandbox for testing, or request access to an existing application.</p>
                <Btn href="/#build-with-abraxas" size="sm">Create a sandbox</Btn>
                <p><a href="/account/applications" className="abx-brand-text-link">Request access to an existing application</a></p>
              </>
            )}
          </ContentCard>
          <p><Link href="/account/applications#recovery-review" className="abx-brand-text-link">Check ownership recovery progress</Link></p>
          <OrganizationTeamPanel
            key={account.account_id}
            accountId={account.account_id}
            memberships={memberships}
            activePartner={data.partner_console.partner_id}
            onMembershipChange={() => {
              void queryClient.invalidateQueries({ queryKey: ["customer-workspace-invitations", account.account_id] });
              void refetch();
            }}
          />
        </>
      )}
    </RedesignPage>
  );
}
