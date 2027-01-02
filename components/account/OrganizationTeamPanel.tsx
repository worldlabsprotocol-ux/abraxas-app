"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Btn } from "@/components/redesign/ui";
import { OwnerRecoveryIntake } from "./OwnerRecoveryIntake";
import { OrganizationOwnershipPanel } from "./OrganizationOwnershipPanel";
import { ContentCard } from "@/components/redesign/RedesignContent";

type Role = "admin" | "operator";
type Invitation = { id: string; role: Role; expires_at: string; partner_id?: string; target_account_id?: string };
type Member = { account_id: string; role: Role | "owner"; status: "active" | "revoked" };
type Team = { role: "owner" | "admin"; members: Member[]; invitations: Invitation[] };
type Membership = { partner_id: string; role: string };

const endpoint = "/api/account/organization-team";
const messages: Record<string, string> = {
  denied: "Your current organization role does not allow this action.",
  invitation_unavailable: "This invitation expired, was canceled, or has already been used.",
  invitation_pending: "This account already has a pending invitation.",
  membership_conflict: "This account already has a membership that cannot be changed here.",
  member_unavailable: "This account is unavailable or its access cannot be changed here.",
  sign_in_required: "Sign in to your Abraxas account and try again.",
  invalid_input: "Check the account ID and role, then try again.",
};

async function request(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, cache: "no-store", credentials: "same-origin" });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(messages[data.code] ?? "Team access is temporarily unavailable. Retry in a moment.");
  return data;
}

export function OrganizationTeamPanel({ accountId, memberships, activePartner, onMembershipChange }: {
  accountId: string;
  memberships: Membership[];
  activePartner?: string | null;
  onMembershipChange: () => void;
}) {
  const managed = memberships.filter(({ role }) => role === "owner" || role === "admin");
  const [selection, setSelection] = useState("");
  const partner = managed.find((entry) => entry.partner_id === selection)?.partner_id
    ?? managed.find((entry) => entry.partner_id === activePartner)?.partner_id
    ?? managed[0]?.partner_id ?? "";
  const [view, setView] = useState<{ partner: string; data: Team } | null>(null);
  const [inbox, setInbox] = useState<Invitation[] | null>(null);
  const [target, setTarget] = useState("");
  const [role, setRole] = useState<Role>("admin");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [revision, setRevision] = useState(0);
  const [acceptedPartner, setAcceptedPartner] = useState<string | null>(null);

  useEffect(() => {
    setSelection(new URLSearchParams(window.location.search).get("organization") ?? "");
  }, []);

  const retry = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setView(null);
    setInbox(null);
    setError("");
    Promise.allSettled([
      request(endpoint),
      partner ? request(endpoint + "?partner=" + encodeURIComponent(partner)) : null,
    ]).then(([incoming, team]) => {
      if (!active) return;
      if (incoming.status === "fulfilled") setInbox(incoming.value.invitations);
      if (team.status === "fulfilled" && team.value) setView({ partner, data: team.value });
      if (incoming.status === "rejected" || team.status === "rejected") {
        setError("Some team information couldn’t be loaded. Check your access or try again.");
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [partner, revision]);

  const team = view?.partner === partner ? view.data : null;
  const canManage = team?.role === "owner";

  async function mutate(action: string, organization: string, fields: Record<string, string>, success: string) {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await request(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, partner: organization, ...fields }),
      });
      if (action === "invite") setTarget("");
      if (action === "accept") setAcceptedPartner(organization);
      setStatus(success);
      onMembershipChange();
      retry();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Team access is temporarily unavailable.");
    } finally {
      setBusy(false);
    }
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void mutate("invite", partner, { target: target.trim(), role }, "Invitation sent to the Abraxas account. It expires in 24 hours.");
  }

  function invitationList(items: Invitation[], incoming: boolean) {
    if (items.length === 0) return <p>No pending invitations.</p>;
    return (
      <ul style={{ paddingInlineStart: "1.2rem", overflowWrap: "anywhere" }}>
        {items.map((item) => {
          const expiresAt = Date.parse(item.expires_at);
          const expired = !Number.isFinite(expiresAt) || expiresAt <= Date.now();
          return (
            <li key={item.id} style={{ marginBlock: "0.5rem" }}>
              {incoming ? item.partner_id : item.target_account_id} · {item.role} · {expired ? "Expired" : "Expires " + new Date(item.expires_at).toLocaleString()}
              {!expired && (incoming ? Boolean(item.partner_id) : canManage) && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                  <Btn size="sm" variant="secondary" disabled={busy || loading}
                    onClick={() => void mutate(incoming ? "accept" : "cancel",
                      incoming ? item.partner_id! : partner, { invitation: item.id },
                      incoming ? "Invitation accepted. You can now open this organization’s applications." : "Invitation canceled.")}>
                    {incoming ? "Accept invitation" : "Cancel invitation"}
                  </Btn>
                  {incoming && item.partner_id && (
                    <Btn size="sm" variant="ghost" disabled={busy || loading}
                      onClick={() => void mutate("decline", item.partner_id!, { invitation: item.id }, "Invitation declined.")}>
                      Decline invitation
                    </Btn>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ContentCard id="organization-team" title="Organization team">
      <div style={{ display: "grid", gap: "0.75rem", overflowWrap: "anywhere" }}>
        <div>
          <p>Share your Abraxas account ID with the organization owner so they can invite you.</p>
          <code translate="no" className="notranslate">{accountId}</code>{" "}
          <Btn size="sm" variant="secondary" onClick={() => {
            setError("");
            void navigator.clipboard.writeText(accountId).then(
              () => setStatus("Account ID copied."),
              () => setStatus("Select and copy the account ID above."),
            );
          }}>Copy account ID</Btn>
        </div>
        {loading && <p role="status">Loading team access…</p>}
        {error && <div><p role="alert">{error}</p><Btn size="sm" variant="secondary" onClick={retry}>Retry</Btn></div>}
        {status && <p role="status">{status}</p>}
        {acceptedPartner && (
          <Link href={"/account/applications?" + new URLSearchParams({ organization: acceptedPartner }) + "#workspace-applications"}>
            Open the organization’s applications
          </Link>
        )}
        {managed.length > 0 && (
          <label>Organization{" "}
            <select style={{ maxWidth: "100%" }} value={partner} disabled={busy} onChange={(event) => {
              const next = event.target.value;
              setSelection(next);
              setTarget("");
              setStatus("");
              const url = new URL(window.location.href);
              url.searchParams.set("organization", next);
              window.history.replaceState(window.history.state, "", url);
            }}>
              {managed.map(({ partner_id }) => <option key={partner_id} value={partner_id} translate="no" className="notranslate">{partner_id}</option>)}
            </select>
          </label>
        )}
        {team && <>
          <p>Your role in this organization: <strong>{team.role}</strong></p>
          <h3>Team members</h3>
          <ul style={{ paddingInlineStart: "1.2rem" }}>
            {team.members.map((member) => (
              <li key={member.account_id} style={{ marginBlock: "0.5rem" }}>
                {member.account_id} · {member.role} · {member.status}
                {canManage && member.role !== "owner" && member.status === "active" && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                    <Btn size="sm" variant="secondary" disabled={busy || loading}
                      onClick={() => void mutate("change_role", partner, { target: member.account_id, role: member.role === "admin" ? "operator" : "admin" }, "Role updated.")}>
                      Change to {member.role === "admin" ? "operator" : "admin"}
                    </Btn>
                    <Btn size="sm" variant="secondary" disabled={busy || loading}
                      onClick={() => {
                        if (window.confirm("Revoke this member’s organization access?")) {
                          void mutate("revoke", partner, { target: member.account_id }, "Access revoked.");
                        }
                      }}>
                      Revoke access
                    </Btn>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {canManage && <form onSubmit={invite} style={{ display: "flex", alignItems: "end", flexWrap: "wrap", gap: "0.5rem" }}>
            <label style={{ display: "grid", maxWidth: "100%" }}>Member’s Abraxas account ID
              <input value={target} onChange={(event) => setTarget(event.target.value)} required
                pattern="abx_ac_[0-9a-f]{32}" autoComplete="off" spellCheck={false} disabled={busy} />
            </label>
            <label style={{ display: "grid" }}>Role
              <select value={role} disabled={busy} onChange={(event) => setRole(event.target.value === "operator" ? "operator" : "admin")}>
                <option value="admin">Administrator</option>
                <option value="operator">Operator</option>
              </select>
            </label>
            <button className="abx-interactive" type="submit" disabled={busy || loading}
              style={{ minHeight: 40, paddingInline: "1rem", background: "var(--btn-primary-bg)", color: "#101010" }}>
              Invite member
            </button>
          </form>}
          <OrganizationOwnershipPanel key={partner} partner={partner} accountId={accountId}
            administrators={team.members.filter((member) => member.role === "admin" && member.status === "active")
              .map((member) => member.account_id)}
            onChange={() => { onMembershipChange(); retry(); }} />
          {team.role === "admin" && <OwnerRecoveryIntake key={partner} partner={partner} />}
          <h3>Pending team invitations</h3>
          {invitationList(team.invitations, false)}
        </>}
        {!loading && inbox && <><h3>Your invitations</h3>{invitationList(inbox, true)}</>}
      </div>
    </ContentCard>
  );
}
