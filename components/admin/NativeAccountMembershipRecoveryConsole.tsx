"use client";
// FILE: components/admin/NativeAccountMembershipRecoveryConsole.tsx
// Admin workflow for PR #796 partner membership recovery (attestation → ownership → invite).

import { useCallback, useRef, useState } from "react";
import type { ProductionAdminRequest } from "@/lib/admin/productionAdminSessionUi";

import { ABRAXAS_FONT_MONO, ABRAXAS_FONT_SANS } from "@/lib/abraxasTypography";

const MONO = ABRAXAS_FONT_MONO;
const FONT = ABRAXAS_FONT_SANS;
const ACCENT = "#bba4ff";

export function NativeAccountMembershipRecoveryConsole({
  adminRequest,
}: {
  adminRequest: ProductionAdminRequest;
}) {
  const [recoveryAttestation, setRecoveryAttestation] = useState("");
  const [ownershipReason, setOwnershipReason] = useState("");
  const [ownershipEvidenceRef, setOwnershipEvidenceRef] = useState("");
  const adminOwnershipApprovalRef = useRef("");
  const [accountId, setAccountId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [applicationId, setApplicationId] = useState("");
  const [grantReason, setGrantReason] = useState(
    "Founder recovery attestation verified; link existing sandbox Launchpad app.",
  );
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const jsonHeaders = useCallback((): HeadersInit => ({ "Content-Type": "application/json" }), []);

  async function runOwnershipReview() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await adminRequest("/api/admin/native-accounts/partner-membership-recovery-ownership-approval", {
        method: "POST",
        headers: jsonHeaders(),
        body: JSON.stringify({
          recovery_attestation: recoveryAttestation.trim(),
          ownership_review_reason: ownershipReason.trim(),
          ownership_evidence_ref: ownershipEvidenceRef.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        account_id?: string;
        partner_id?: string;
        application_id?: string;
        admin_ownership_approval?: string;
        entitlement?: { kind?: string };
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Ownership review failed");
      }
      if (!data.account_id || !data.partner_id || !data.application_id || !data.admin_ownership_approval) {
        throw new Error("The ownership review response was incomplete.");
      }
      setAccountId(data.account_id);
      setPartnerId(data.partner_id ?? "");
      setApplicationId(data.application_id ?? "");
      adminOwnershipApprovalRef.current = data.admin_ownership_approval ?? "";
      setNotice(
        `Ownership review recorded (${data.entitlement?.kind ?? "review"}). Continue with invitation grant when ready.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ownership review failed");
    } finally {
      setBusy(false);
    }
  }

  async function applyInvitationGrant() {
    if (!adminOwnershipApprovalRef.current || complete) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const approval = adminOwnershipApprovalRef.current.trim();
      const res = await adminRequest("/api/admin/native-accounts/partner-membership-invite", {
        method: "POST",
        headers: jsonHeaders(),
        body: JSON.stringify({
          account_id: accountId.trim(),
          partner_id: partnerId.trim(),
          application_id: applicationId.trim(),
          reason: grantReason.trim(),
          recovery_attestation: recoveryAttestation.trim(),
          admin_ownership_approval: approval || undefined,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; already_member?: boolean };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? "Invitation grant failed");
      }
      adminOwnershipApprovalRef.current = "";
      setRecoveryAttestation("");
      setComplete(true);
      setNotice(data.already_member ? "Account was already a member — session can resume." : "Membership grant applied.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invitation grant failed");
    } finally {
      setBusy(false);
    }
  }

  const reviewed = Boolean(accountId && partnerId && applicationId);
  return (
    <section aria-labelledby="recovery-heading" style={{
      display: "grid", gap: "1rem", maxWidth: "52rem", padding: "clamp(1rem, 4vw, 1.75rem)",
      border: "1px solid var(--border, #343041)", borderRadius: 16, background: "var(--surface-inset, #121018)",
      fontFamily: FONT, overflowWrap: "anywhere", minWidth: 0,
    }}>
      <div>
        <h2 id="recovery-heading" style={{ margin: 0 }}>Recover application access</h2>
        <p style={{ lineHeight: 1.55 }}>Verify eligibility for the existing sandbox application before approving membership.</p>
      </div>
      <ol aria-label="Recovery stages" style={{ display: "flex", flexWrap: "wrap", columnGap: "2rem", rowGap: ".4rem", margin: 0, paddingLeft: "1.25rem" }}>
        <li aria-current={!reviewed ? "step" : undefined}>Review ownership</li>
        <li aria-current={reviewed && !complete ? "step" : undefined}>Approve membership</li>
        <li aria-current={complete ? "step" : undefined}>Resume application</li>
      </ol>
      {!reviewed && <>
        <label style={labelStyle}>
          Recovery attestation from requester
          <textarea value={recoveryAttestation} onChange={(e) => setRecoveryAttestation(e.target.value)}
            rows={3} style={textAreaStyle} spellCheck={false} autoComplete="off" />
        </label>
        <p style={{ margin: 0 }}>Use the attestation shared through a secure channel. Verify ownership independently using the application or provisioning record.</p>
        <label style={labelStyle}>
          Ownership review reason
          <textarea value={ownershipReason} onChange={(e) => setOwnershipReason(e.target.value)} rows={2} style={textAreaStyle} />
        </label>
        <label style={labelStyle}>
          Ownership evidence reference
          <input value={ownershipEvidenceRef} onChange={(e) => setOwnershipEvidenceRef(e.target.value)} style={inputStyle} />
        </label>
        <button type="button" disabled={busy || !recoveryAttestation.trim() || !ownershipReason.trim() || !ownershipEvidenceRef.trim()}
          onClick={() => void runOwnershipReview()} style={primaryBtn}>
          {busy ? "Recording review…" : "Record ownership review"}
        </button>
      </>}
      {reviewed && <>
        <dl style={{ display: "grid", gap: ".5rem", margin: 0 }}>
          <div><dt>Requester account</dt><dd style={{ margin: 0 }}>{accountId}</dd></div>
          <div><dt>Partner</dt><dd style={{ margin: 0 }}>{partnerId}</dd></div>
          <div><dt>Application</dt><dd style={{ margin: 0 }}>{applicationId}</dd></div>
        </dl>
        {complete ? <p>The requester can return to Applications and resume Launchpad.</p> : <>
          <label style={labelStyle}>
            Grant reason
            <input value={grantReason} onChange={(e) => setGrantReason(e.target.value)} style={inputStyle} />
          </label>
          <button type="button" disabled={busy || !grantReason.trim()} onClick={() => void applyInvitationGrant()} style={primaryBtn}>
            {busy ? "Approving membership…" : "Approve membership"}
          </button>
          <button type="button" disabled={busy} onClick={() => {
            adminOwnershipApprovalRef.current = "";
            setAccountId("");
            setPartnerId("");
            setApplicationId("");
            setRecoveryAttestation("");
            setOwnershipReason("");
            setOwnershipEvidenceRef("");
            setError("");
            setNotice("");
          }} style={{ ...primaryBtn, background: "transparent", color: "inherit", border: "1px solid var(--border, #343041)" }}>
            Start over
          </button>
        </>}
      </>}
      {error && <p role="alert" style={{ color: "#fca5a5", margin: 0 }}>
        {error === "recovery_attestation_invalid" ? "The attestation is invalid or expired. Ask the requester to check their recovery status." : error}
      </p>}
      {notice && <p role="status" style={{ color: ACCENT, margin: 0 }}>{notice}</p>}
    </section>
  );
}

const labelStyle = {
  display: "grid",
  gap: "0.35rem",
  fontFamily: FONT,
  fontSize: "0.72rem",
  fontWeight: 700,
};

const inputStyle = {
  fontFamily: MONO,
  fontSize: "0.72rem",
  padding: "0.55rem 0.65rem",
  borderRadius: 8,
  border: "1px solid #334155",
  background: "#0f1419",
  color: "#f0f0f0",
};

const textAreaStyle = {
  ...inputStyle,
  resize: "vertical" as const,
};

const primaryBtn = {
  fontFamily: FONT,
  fontSize: "0.78rem",
  fontWeight: 700,
  padding: "0.55rem 0.85rem",
  borderRadius: 8,
  border: "none",
  background: ACCENT,
  color: "#0a0c10",
  cursor: "pointer",
  width: "fit-content",
};
