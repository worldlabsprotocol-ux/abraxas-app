"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Btn } from "@/components/redesign/ui";
import { humanIntegrationEventLabel } from "@/lib/partner/launchpad/firstSuccessUx";

type ActivityEvent = { id: string | null; event_type: string | null; created_at: string | null };

const customerEvents = new Set([
  "application_provisioned", "verification_started", "receipt_issued", "receipt_verified",
  "verification_failed", "verification_unavailable", "production_access_requested",
  "production_access_approved", "production_access_rejected",
]);

export function CustomerApplicationActivity({ partnerId, applicationId }: { partnerId: string; applicationId: string }) {
  const activity = useQuery({
    queryKey: ["customer-application-activity", partnerId, applicationId],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/launchpad/applications/${encodeURIComponent(applicationId)}/activity?limit=20`, {
        cache: "no-store", signal,
      });
      if ([401, 403, 404].includes(response.status)) throw new Error("access_changed");
      if (!response.ok) throw new Error("activity_unavailable");
      const data = await response.json() as { ok?: boolean; events?: ActivityEvent[] };
      if (!data.ok || !Array.isArray(data.events)) throw new Error("activity_unavailable");
      return data.events;
    },
    retry: false,
  });
  if (activity.isPending) return <p role="status">Loading recent activity…</p>;
  if (activity.isError) {
    const denied = activity.error.message === "access_changed";
    return <>
      <p role="alert">{denied ? "You no longer have access to this application. Check your active organization." : "We couldn’t load this application’s activity."}</p>
      <Btn size="sm" variant="secondary" onClick={() => void activity.refetch()}>Retry activity</Btn>
    </>;
  }
  const events = activity.data.filter(event => event.id && event.event_type && customerEvents.has(event.event_type));
  return (
    <div>
      {events.length ? (
        <ul style={{ paddingInlineStart: "1.25rem" }}>
          {events.map(event => (
            <li key={event.id}>
              {humanIntegrationEventLabel(event.event_type!)}
              {event.created_at && Number.isFinite(Date.parse(event.created_at)) && (
                <> · <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString(document.documentElement.lang || undefined)}</time></>
              )}
            </li>
          ))}
        </ul>
      ) : <p>No recent activity to show. Open the application to run a check.</p>}
      {events.some(event => event.event_type === "receipt_issued" || event.event_type === "receipt_verified") && (
        <p>These entries show what happened at the time. <Link href="/verify">Check a receipt file</Link> to assess its validity.</p>
      )}
    </div>
  );
}
