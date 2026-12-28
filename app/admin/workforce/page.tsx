"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { RecoveryReviewPanel } from "@/components/account/RecoveryReviewPanel";
import { OwnerRecoveryIntake } from "@/components/account/OwnerRecoveryIntake";
import { OrganizationOwnershipPanel } from "@/components/account/OrganizationOwnershipPanel";
import { Btn } from "@/components/redesign/ui";
import { ContentCard } from "@/components/redesign/RedesignContent";

type DelegatedRole = "administrator" | "operations" | "security" | "auditor";
type Role = "owner" | DelegatedRole;
type Member = { identity_id: string; role: Role; status: string; expires_at: string | null };
type Invitation = { id: string; role: DelegatedRole; expires_at: string; target_id?: string };
type AuditEvent = { actor_id: string; target_id: string; action: string; previous_role: Role | null; role: Role | null; created_at: string };
type OperationsSummary = {
  window_hours: number;
  generated_at: string;
  observed_usage: "durable_sample" | "runtime_sample" | "unavailable";
  requests: number;
  errors: number;
  rate_limited: number;
  audit_persistence_failures: number;
};
type Overview = {
  identity: { id: string; email: string | null };
  role: Role | null;
  members: Member[];
  invitations: Invitation[];
  pending: Invitation[];
};

const route = "/api/admin/workforce";
const roles: DelegatedRole[] = ["administrator", "operations", "security", "auditor"];
const scopedRoles: DelegatedRole[] = ["operations", "auditor"];
const permissions: Record<Role, string> = {
  owner: "Manage company grants, review the workforce audit, and monitor Partner Flow.",
  administrator: "Manage operations and auditor grants and monitor Partner Flow.",
  operations: "View the company workforce roster and monitor Partner Flow.",
  security: "Review workforce access and audit history.",
  auditor: "Read workforce audit history.",
};

const messages: Record<string, string> = {
  denied: "Your workforce role does not allow this action.",
  invalid_input: "Check the workforce ID, role, and confirmation.",
  invitation_pending: "That account already has a pending invitation.",
  invitation_unavailable: "This invitation is expired, canceled, or already used.",
  grant_unavailable: "This grant is no longer active.",
  grant_conflict: "This identity already has an active grant.",
  sign_in_required: "Sign in again with Google to continue.",
};

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { ...init, cache: "no-store", credentials: "same-origin" });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(messages[data.code] ?? "Workforce access is unavailable. Try again or contact a company owner.");
  return data as T;
}

function date(value: string) { return new Date(value).toLocaleString(); }
function expired(value: string) { return new Date(value).getTime() <= Date.now(); }

export default function WorkforcePage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [operations, setOperations] = useState<OperationsSummary | null>(null);
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [target, setTarget] = useState("");
  const [role, setRole] = useState<DelegatedRole>("operations");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setOperations(null);
    setEvents(null);
    setError("");
    try {
      setOverview(await request<Overview>(route));
    } catch (failure) {
      setOverview(null);
      setError(failure instanceof Error ? failure.message : "Workforce access is unavailable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const canManage = overview?.role === "owner" || overview?.role === "administrator";
  const canAudit = overview?.role === "owner" || overview?.role === "security" || overview?.role === "auditor";
  const canMonitor = canManage || overview?.role === "operations";
  const availableRoles = overview?.role === "owner" ? roles : scopedRoles;
  const controlsDisabled = busy || loading;
  const invitationRole = availableRoles.includes(role) ? role : "operations";

  async function mutate(payload: object, success: string) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await request(route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      setStatus(success);
      setTarget("");
      setConfirmed(false);
      await reload();
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Workforce access is unavailable.";
      await reload();
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function inspectAudit() {
    setBusy(true);
    setError("");
    setEvents(null);
    try {
      const outcome = await request<{ events: AuditEvent[] }>(route + "?view=audit");
      setEvents(outcome.events);
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Audit history is unavailable.";
      await reload();
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  async function monitorOperations() {
    setBusy(true);
    setError("");
    setOperations(null);
    try {
      setOperations(await request<OperationsSummary>(route + "?view=operations"));
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "Partner Flow health is unavailable.";
      await reload();
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void mutate({ action: "invite", target: target.trim(), role: invitationRole, confirmed }, "Invitation created. It expires in 24 hours.");
  }

  function invitations(items: Invitation[], incoming: boolean) {
    if (!items.length) return <p>No pending invitations.</p>;
    return <ul>{items.map(item => (
      <li key={item.id} style={{ marginBlock: "0.65rem" }}>
        {item.target_id && <><code>{item.target_id}</code>{" · "}</>}
        {item.role} · {expired(item.expires_at) ? "Expired" : "Expires " + date(item.expires_at)}
        {!expired(item.expires_at) && <div>
          <Btn size="sm" variant="secondary" disabled={controlsDisabled} onClick={() => void mutate(
            { action: incoming ? "accept" : "cancel", invitation: item.id },
            incoming ? "Workforce invitation accepted." : "Invitation canceled.",
          )}>{incoming ? "Accept invitation" : "Cancel invitation"}</Btn>
        </div>}
      </li>
    ))}</ul>;
  }

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", display: "grid", gap: "1rem", padding: "1rem", overflowWrap: "anywhere" }}>
      <h1>Company workforce</h1>
      {loading && <p role="status">Checking workforce access…</p>}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {!loading && !overview && <Btn size="sm" onClick={() => void reload()}>Retry access check</Btn>}
      {overview && <>
        <ContentCard title="Your company access">
          {overview.identity.email && <p>{overview.identity.email}</p>}
          <p>{overview.role ? <><strong>{overview.role}</strong> · {permissions[overview.role]}</> : "No active workforce grant. Share your workforce ID with an authorized company owner."}</p>
          <code>{overview.identity.id}</code>{" "}
          <Btn variant="secondary" size="sm" onClick={() => {
            const copy = navigator.clipboard?.writeText(overview.identity.id);
            if (!copy) { setStatus("Select and copy the workforce ID above."); return; }
            void copy.then(() => setStatus("Workforce ID copied."), () => setStatus("Select and copy the workforce ID above."));
          }}>Copy workforce ID</Btn>
          <h3>Your invitations</h3>
          {invitations(overview.invitations, true)}
        </ContentCard>
        {overview.members.length > 0 && <ContentCard title="Company staff">
          <ul>{overview.members.map(member => (
            <li key={member.identity_id} style={{ marginBlock: "0.75rem" }}>
              <code>{member.identity_id}</code>{" · "}{member.role} · {member.status}
              {member.expires_at && " · Grant expires " + date(member.expires_at)}
              {canManage && member.status === "active" && member.role !== "owner" &&
                member.identity_id !== overview.identity.id && availableRoles.includes(member.role) && (
                <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                  <label>Change role{" "}
                    <select aria-label={"Change role for " + member.identity_id} value={member.role} disabled={controlsDisabled}
                      onChange={(event) => {
                        const nextRole = event.target.value;
                        if (window.confirm("Change this person’s company workforce role?")) {
                          void mutate({ action: "change_role", target: member.identity_id, role: nextRole, confirmed: true }, "Workforce role updated.");
                        }
                      }}>
                      {availableRoles.map(item => <option key={item}>{item}</option>)}
                    </select>
                  </label>
                  <Btn size="sm" variant="secondary" disabled={controlsDisabled} onClick={() => {
                    if (window.confirm("Revoke this person’s company workforce access?")) {
                      void mutate({ action: "revoke", target: member.identity_id, confirmed: true }, "Workforce access revoked.");
                    }
                  }}>Revoke access</Btn>
                </div>
              )}
            </li>
          ))}</ul>
        </ContentCard>}
        {canManage && <ContentCard title="Invite a workforce member">
          <form onSubmit={invite} style={{ display: "grid", gap: "0.75rem" }}>
            <label style={{ display: "grid" }}>Verified workforce ID
              <input value={target} onChange={(event) => { setTarget(event.target.value); setConfirmed(false); }} required
                pattern="staff_[0-9a-f]{64}" autoComplete="off" spellCheck={false} disabled={controlsDisabled} />
            </label>
            <label>Role{" "}
              <select value={invitationRole} disabled={controlsDisabled} onChange={(event) => {
                setRole(event.target.value as DelegatedRole);
                setConfirmed(false);
              }}>
                {availableRoles.map(item => <option key={item}>{item}</option>)}
              </select>
            </label>
            <p>{permissions[invitationRole]}</p>
            <label><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> I verified this workforce ID with the intended recipient.</label>
            <button className="abx-interactive" type="submit" disabled={controlsDisabled || !confirmed}
              style={{ minHeight: 40, background: "var(--btn-primary-bg)", color: "#101010" }}>Create invitation</button>
          </form>
          <h3>Pending invitations</h3>
          {invitations(overview.pending, false)}
        </ContentCard>}
        {canMonitor && <ContentCard title="Partner Flow operations">
          <Btn size="sm" variant="secondary" disabled={controlsDisabled} onClick={() => void monitorOperations()}>Check Partner Flow activity</Btn>
          {operations && (
            operations.observed_usage === "unavailable" ? <p role="status">No usage sample was available. Operational health is unknown.</p> :
              <div role="status">
                <p>{operations.observed_usage === "durable_sample" ? "Database usage sample" : "Current runtime sample"} · {operations.window_hours} hours · {date(operations.generated_at)}</p>
                <dl>
                  <dt>Requests observed</dt><dd>{operations.requests}</dd>
                  <dt>Errors observed</dt><dd>{operations.errors}</dd>
                  <dt>Rate-limited requests</dt><dd>{operations.rate_limited}</dd>
                  <dt>Audit storage failures</dt><dd>{operations.audit_persistence_failures}</dd>
                </dl>
              </div>
          )}
        </ContentCard>}
        {overview.role && ["owner","administrator","security"].includes(overview.role) &&
          <ContentCard title="Succession">
            <OrganizationOwnershipPanel workforce accountId={overview.identity.id}
              administrators={overview.members.filter(member => member.role === "administrator" && member.status === "active")
                .map(member => member.identity_id)}
              onChange={() => void reload()} />
          </ContentCard>}
        {(overview.role === "administrator" || overview.role === "security") &&
          <ContentCard title="Recovery"><OwnerRecoveryIntake /></ContentCard>}
        <RecoveryReviewPanel workforce key={overview.identity.id} />
        {canAudit && <ContentCard title="Workforce audit">
          <Btn size="sm" variant="secondary" disabled={controlsDisabled} onClick={() => void inspectAudit()}>Load audit history</Btn>
          {events && (events.length === 0 ? <p>No workforce changes recorded.</p> : <ol>{events.map((event, index) => (
            <li key={event.created_at + ":" + index} style={{ marginBlock: "0.65rem" }}>
              <span>{date(event.created_at)} · {event.action}{event.previous_role ? " · Previous role " + event.previous_role : ""}
                {event.role ? " · Role " + event.role : ""}</span>
              <div>Actor <code>{event.actor_id}</code></div>
              <div>Subject <code>{event.target_id}</code></div>
            </li>
          ))}</ol>)}
        </ContentCard>}
      </>}
    </div>
  );
}
