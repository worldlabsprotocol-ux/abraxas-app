"use client";

import { useEffect, useState } from "react";
import { CustomerReceiptHistory } from "./CustomerReceiptHistory";
import { CustomerApplicationActivity } from "./CustomerApplicationActivity";
import { Btn } from "@/components/redesign/ui";
import { launchpadResumeHref } from "@/lib/partner/activationPath";
import type { LaunchpadWorkspaceView } from "@/lib/partner/launchpad/types";

export function AccountLaunchpadApplications({ partnerId, canProvision }: {
  partnerId: string;
  canProvision: boolean;
}) {
  const [workspace, setWorkspace] = useState<LaunchpadWorkspaceView | null>(null);
  const [error, setError] = useState("");
  const [activityAppId, setActivityAppId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setWorkspace(null);
    setError("");
    void (async () => {
      try {
        const response = await fetch("/api/launchpad/applications", { cache: "no-store", signal: controller.signal });
        if (response.status === 401 || response.status === 403) {
          throw Error("Your organization access is no longer active. Reattach an authorized session.");
        }
        if (!response.ok) throw Error("Applications could not be loaded. Retry to check the workspace.");
        const data: { workspace?: LaunchpadWorkspaceView } = await response.json();
        if (data.workspace?.partner_id !== partnerId) {
          throw Error("The active organization changed. Refresh Applications to continue.");
        }
        if (!controller.signal.aborted) {
          setWorkspace(data.workspace);
          const requested = new URLSearchParams(window.location.search).get("receipt_application");
          if (requested && data.workspace.applications.some(application => application.id === requested)) {
            setActivityAppId(requested);
          }
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Applications are unavailable.");
      }
    })();
    return () => controller.abort();
  }, [partnerId, version]);

  const current = workspace?.partner_id === partnerId ? workspace : null;
  return <section aria-label="Organization applications" style={{ overflowWrap: "anywhere" }}>
    <h3>Applications</h3>
    {!current && !error && <p role="status">Loading applications for this organization…</p>}
    {error && <div><p role="alert">{error}</p>
      <Btn variant="secondary" size="sm" onClick={() => setVersion(value => value + 1)}>Retry applications</Btn>
    </div>}
    {current && <>
      <p>Organization: <strong>{current.display_name}</strong></p>
      {current.applications.length === 0 ? <p>No applications are available for this organization.</p> :
        <ul style={{ paddingInlineStart: "1.25rem" }}>{current.applications.map(app =>
          <li key={app.id} style={{ marginBlockEnd: "0.75rem" }}>
            <div>
              <strong>{app.display_name || app.application_name}</strong>
              {" · "}{app.environment === "sandbox" ? "Sandbox" : "Production"}
              {" · "}{app.status === "active" ? "Active" : app.status === "pending" ? "Pending setup" : "Suspended"}
            </div>
            {app.status !== "suspended" && <Btn href={launchpadResumeHref(app.id)} size="sm">Open application</Btn>}
            <details open={activityAppId === app.id} onToggle={event => {
              if (event.currentTarget.open) setActivityAppId(app.id);
              else setActivityAppId(current => current === app.id ? null : current);
            }}>
              <summary>Recent activity and receipts</summary>
              {activityAppId === app.id && (
                <div key={app.id}>
                  <CustomerReceiptHistory partnerId={partnerId} applicationId={app.id} />
                  <h4>Recent application activity</h4>
                  <CustomerApplicationActivity partnerId={partnerId} applicationId={app.id} />
                </div>
              )}
            </details>
          </li>
        )}</ul>}
      {canProvision && current.can_create_application === true && <Btn href={launchpadResumeHref()} size="sm" variant="secondary">Manage applications in Launchpad</Btn>}
    </>}
  </section>;
}
