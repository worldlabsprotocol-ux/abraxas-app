"use client";

import Link from "next/link";
import { customerApplicationsHref } from "@/lib/account/customerApplicationsHref";
import { useQuery } from "@tanstack/react-query";
import { ContentCard } from "@/components/redesign/RedesignContent";
import { Btn } from "@/components/redesign/ui";
import type { AccountOverviewPayload } from "@/lib/account/buildAccountOverview";

export function CustomerWorkspaceSummary({ account, activePartner }: {
  account: AccountOverviewPayload["native_account"];
  activePartner?: string | null;
}) {
  const invitations = useQuery({
    queryKey: ["customer-workspace-invitations", account.account_id],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/account/organization-team", { cache: "no-store", signal });
      if (!response.ok) throw new Error("invitations_unavailable");
      const data = await response.json() as { ok?: boolean; invitations?: { expires_at: string }[] };
      if (!data.ok || !Array.isArray(data.invitations)) throw new Error("invitations_unavailable");
      return data.invitations;
    },
  });
  const pending = invitations.data?.filter(item => Date.parse(item.expires_at) > Date.now()).length;

  return (
    <ContentCard title="Your workspace">
      <p>Open an organization below, or review your invitations.</p>
      {account.partner_memberships.length > 0 ? (
        <ul aria-label="Your organizations" style={{ paddingInlineStart: "1.25rem", overflowWrap: "anywhere" }}>
          {account.partner_memberships.map(({ partner_id, role }) => (
            <li key={partner_id}>
              <span translate="no" className="notranslate">{partner_id}</span> · {role}
              {partner_id === activePartner ? " · Open in this workspace" : ""}
              <div><Link href={customerApplicationsHref({ organization: partner_id })}>Open applications</Link></div>
            </li>
          ))}
        </ul>
      ) : <p>Your organizations will appear here after you create a sandbox or accept an invitation.</p>}
      {invitations.isPending && <p role="status">Checking invitations…</p>}
      {invitations.isError && (
        <div>
          <p role="alert">We couldn’t load your invitations.</p>
          <Btn size="sm" variant="secondary" onClick={() => void invitations.refetch()}>Retry invitations</Btn>
        </div>
      )}
      {!invitations.isError && pending !== undefined && (
        <p>{pending > 0 ? <Link href="/account/organizations">Review pending invitations ({pending})</Link> : "No pending invitations."}</p>
      )}
    </ContentCard>
  );
}
