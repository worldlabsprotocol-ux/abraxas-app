"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Btn } from "@/components/redesign/ui";
import { ABRAXAS_FONT_MONO, ABRAXAS_FONT_SANS } from "@/lib/abraxasTypography";
import {
  ACCOUNT_PARTNER_RECOVERY_ADMIN_NOTE,
  ACCOUNT_PARTNER_RECOVERY_API_KEY_FALLBACK,
  ACCOUNT_PARTNER_RECOVERY_REQUEST_BODY,
  ACCOUNT_PARTNER_RECOVERY_REQUEST_TITLE,
} from "@/lib/account/accountHubCopy";
import {
  fetchPartnerMembershipRecoveryPreview,
  requestPartnerMembershipRecoveryAttestation,
} from "@/lib/partner/launchpad/partnerMembershipRecoveryClient";

type RecoveryStatus = {
  application_id: string;
  partner_id: string;
  expires_at: string;
  consumed_at: string | null;
};

const FONT = ABRAXAS_FONT_SANS;
const MONO = ABRAXAS_FONT_MONO;

function recoveryError(code: string, status: number, preview = false): string {
  if (status === 401) return "Your session expired. Sign in again to continue.";
  if (code === "recovery_unavailable") return "Application recovery is unavailable in this environment. Use the approved Gate B environment.";
  if (code === "application_not_found") return "No application matched those application and partner IDs.";
  if (!preview && code === "recovery_result_unknown") return "The recovery result could not be confirmed. Ask an administrator to check before submitting again.";
  return preview ? "Could not check application recovery eligibility." : "The server declined the recovery request. Check the application and partner with your administrator.";
}

export function PartnerMembershipRecoveryPanel({
  nativeAccountSignedIn,
  defaultApplicationId,
  defaultPartnerId,
  onMembershipLinked,
}: {
  nativeAccountSignedIn: boolean;
  defaultApplicationId?: string;
  defaultPartnerId?: string;
  onMembershipLinked?: () => void;
}) {
  const [recovery, setRecovery] = useState<RecoveryStatus | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [clock, setClock] = useState(Date.now);
  const [applicationId, setApplicationId] = useState(defaultApplicationId ?? "");
  const [partnerId, setPartnerId] = useState(defaultPartnerId ?? "");
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [statusText, setStatusText] = useState("");
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [busy, setBusy] = useState(false);
  const [resultUnknown, setResultUnknown] = useState(false);
  const submittingRef = useRef(false);
  const [attestationId, setAttestationId] = useState<string | null>(null);
  const [attestationExpires, setAttestationExpires] = useState<string | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const attestationTokenRef = useRef<string | null>(null);

  const refreshStatus = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch("/api/auth/native/partner-membership-recovery-attestation", {
      credentials: "include", cache: "no-store", signal,
    });
    if (!res.ok) throw new Error("Recovery status unavailable");
    const data = await res.json() as { ok: boolean; request: RecoveryStatus | null };
    if (!data.ok || !("request" in data)) throw new Error("Recovery status unavailable");
    if (!signal?.aborted) {
      setRecovery(data.request);
      setClock(Date.now());
      setStatusLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!nativeAccountSignedIn) return;
    const controller = new AbortController();
    void refreshStatus(controller.signal).catch(() => {
      if (!controller.signal.aborted) setError("Could not load recovery status. Reload this page before requesting access.");
    });
    return () => controller.abort();
  }, [nativeAccountSignedIn, refreshStatus]);

  useEffect(() => {
    if (!recovery || recovery.consumed_at) return;
    const remaining = Date.parse(recovery.expires_at) - Date.now();
    if (remaining <= 0) return;
    const timeout = window.setTimeout(() => setClock(Date.now()), Math.min(remaining, 2_147_483_647));
    return () => window.clearTimeout(timeout);
  }, [recovery]);

  const expired = Boolean(recovery && Date.parse(recovery.expires_at) <= clock);
  const sameTarget = recovery?.application_id === applicationId.trim() && recovery?.partner_id === partnerId.trim();
  const pending = Boolean(sameTarget && recovery && !recovery.consumed_at && !expired);

  useEffect(() => {
    if (defaultApplicationId) setApplicationId(defaultApplicationId);
    if (defaultPartnerId) setPartnerId(defaultPartnerId);
  }, [defaultApplicationId, defaultPartnerId]);

  const runPreview = useCallback(async () => {
    if (!nativeAccountSignedIn) return;
    const app = applicationId.trim();
    const partner = partnerId.trim();
    if (!app || !partner) {
      setPreviewText(null);
      setPreviewError("");
      return;
    }
    setPreviewError("");
    try {
      const preview = await fetchPartnerMembershipRecoveryPreview({
        applicationId: app,
        partnerId: partner,
      });
      if (!preview.ok) {
        setPreviewText(null);
        setPreviewError(recoveryError(preview.error, preview.status, true));
        return;
      }
      if (preview.membership_status === "already_linked") {
        setPreviewText("This account is already linked to that partner. Use Resume Launchpad with account.");
        onMembershipLinked?.();
        return;
      }
      const ent = preview.entitlement as { kind?: string; basis?: string };
      if (ent.kind === "admin_review_required") {
        setPreviewText(
          "Platform administrator review is required before membership can be granted. Requesting access creates a short-lived attestation for admin verification — it does not grant Launchpad by itself.",
        );
      } else if (ent.kind === "entitlement_conflict") {
        setPreviewText(
          "This application is already bound to a different Abraxas account. Contact support — automatic recovery is blocked.",
        );
      } else if (ent.kind === "server_verified_enrollment") {
        setPreviewText(
          "Server-verified sandbox enrollment matches this account. An administrator can complete the invitation grant after you submit a recovery attestation.",
        );
      } else {
        setPreviewText("Recovery preview ready. Submit a request when you are ready.");
      }
    } catch {
      setPreviewText(null);
      setPreviewError("Could not reach the server to check recovery eligibility.");
    }
  }, [applicationId, nativeAccountSignedIn, onMembershipLinked, partnerId]);

  useEffect(() => {
    void runPreview();
  }, [runPreview]);

  async function submitRecoveryRequest() {
    if (submittingRef.current || !statusLoaded || pending || resultUnknown) return;
    submittingRef.current = true;
    setBusy(true);
    setError("");
    setStatusText("");
    attestationTokenRef.current = null;
    setAttestationId(null);
    setAttestationExpires(null);
    setCopyNotice("");
    try {
      const result = await requestPartnerMembershipRecoveryAttestation({
        applicationId,
        partnerId,
      });
      if (!result.ok) {
        if (result.error === "recovery_request_pending") {
          setError("A request is already active. Use the previously copied attestation or wait until it expires.");
          await refreshStatus();
          return;
        }
        setResultUnknown(result.error === "recovery_result_unknown");
        setError(recoveryError(result.error, result.status));
        return;
      }
      setRecovery({ application_id: result.application_id, partner_id: result.partner_id, expires_at: result.expires_at, consumed_at: null });
      setClock(Date.now());
      setAttestationId(result.attestation_id);
      setAttestationExpires(result.expires_at);
      attestationTokenRef.current = result.recovery_attestation;
      setStatusText(
        `Recovery request recorded for account ${result.account_id}. Valid until ${new Date(result.expires_at).toLocaleString("en-US", { timeZone: "America/Los_Angeles", timeZoneName: "short" })}.`,
      );
    } catch {
      setResultUnknown(true);
      setError(recoveryError("recovery_result_unknown", 0));
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  async function copyAttestationForAdmin() {
    setCopyNotice("");
    const token = attestationTokenRef.current;
    if (!token) {
      setCopyNotice("Submit a recovery request first.");
      return;
    }
    try {
      await navigator.clipboard.writeText(token);
      setCopyNotice("Attestation copied for your administrator. Do not share it in public channels.");
    } catch {
      setCopyNotice("Could not copy automatically. Use Admin → Partners → Account recovery while signed in as admin.");
    }
  }

  if (!nativeAccountSignedIn) {
    return (
      <p style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-muted)", margin: 0 }}>
        Sign in with your Abraxas account to request authorized access to an existing application.
      </p>
    );
  }

  return (
    <div style={{ display: "grid", gap: "0.65rem", marginTop: "0.75rem", paddingTop: "0.75rem", borderTop: "1px solid var(--border)" }}>
      <div>
        <div style={{ fontFamily: FONT, fontSize: "0.78rem", fontWeight: 700, color: "var(--text-primary)" }}>
          {ACCOUNT_PARTNER_RECOVERY_REQUEST_TITLE}
        </div>
        <p style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-muted)", lineHeight: 1.55, margin: "0.25rem 0 0" }}>
          {ACCOUNT_PARTNER_RECOVERY_REQUEST_BODY}
        </p>
      </div>
      <label style={{ display: "grid", gap: "0.3rem", fontFamily: FONT, fontSize: "0.72rem", fontWeight: 700 }}>
        Application ID
        <input
          value={applicationId}
          onChange={(e) => setApplicationId(e.target.value)}
          disabled={busy || Boolean(attestationId && !expired) || resultUnknown}
          style={inputStyle}
          spellCheck={false}
          autoComplete="off"
        />
      </label>
      <label style={{ display: "grid", gap: "0.3rem", fontFamily: FONT, fontSize: "0.72rem", fontWeight: 700 }}>
        Partner ID
        <input
          value={partnerId}
          onChange={(e) => setPartnerId(e.target.value)}
          disabled={busy || Boolean(attestationId && !expired) || resultUnknown}
          style={inputStyle}
          spellCheck={false}
          autoComplete="off"
        />
      </label>
      {previewText ? (
        <p style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-secondary)", margin: 0, lineHeight: 1.55 }}>
          {previewText}
        </p>
      ) : null}
      {error || previewError ? (
        <p style={{ fontFamily: FONT, fontSize: "0.72rem", color: "#EF4444", margin: 0 }} role="alert">
          {error || previewError}
        </p>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
        <Btn size="sm" disabled={busy || !statusLoaded || pending || resultUnknown || !applicationId.trim() || !partnerId.trim()} onClick={() => void submitRecoveryRequest()}>
          {busy ? "Requesting access…" : sameTarget && expired ? "Renew expired request" : "Request authorized access"}
        </Btn>
        <Btn size="sm" variant="secondary" disabled={busy || !attestationId || expired} onClick={() => void copyAttestationForAdmin()}>
          Copy attestation for administrator
        </Btn>
      </div>
      {recovery && (
        <section aria-label="Previous recovery request" style={{ border: "1px solid var(--border)", borderRadius: 12, padding: "0.85rem", overflowWrap: "anywhere" }}>
          <strong>{recovery.consumed_at ? "Attestation used" : expired ? "Request expired" : "Request awaiting administrator"}</strong>
          <p>Application {recovery.application_id} · Partner {recovery.partner_id}</p>
          <p>Expires <time dateTime={recovery.expires_at}>{new Date(recovery.expires_at).toLocaleString()}</time></p>
          {recovery.consumed_at ? <p>Check whether your account can resume the application.</p> :
            expired ? <Btn size="sm" variant="secondary" onClick={() => {
              setApplicationId(recovery.application_id);
              setPartnerId(recovery.partner_id);
            }}>Use these details to renew</Btn> :
              <p>Send the attestation you copied to an authorized administrator through a secure channel. If you no longer have it, wait for expiry before renewing.</p>}
        </section>
      )}
      {statusText && !expired ? (
        <p role="status" style={{ fontFamily: MONO, fontSize: "0.68rem", color: "var(--text-primary)", margin: 0, lineHeight: 1.5 }}>
          {statusText}
          {attestationId ? ` Attestation ID: ${attestationId}.` : ""}
        </p>
      ) : null}
      {copyNotice ? (
        <p style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-secondary)", margin: 0 }}>{copyNotice}</p>
      ) : null}
      <p style={{ fontFamily: FONT, fontSize: "0.68rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.5 }}>
        {ACCOUNT_PARTNER_RECOVERY_ADMIN_NOTE}
      </p>
      <p style={{ fontFamily: FONT, fontSize: "0.68rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.5 }}>
        {ACCOUNT_PARTNER_RECOVERY_API_KEY_FALLBACK}
      </p>
    </div>
  );
}

const inputStyle = {
  fontFamily: ABRAXAS_FONT_MONO,
  fontSize: "0.72rem",
  padding: "0.55rem 0.65rem",
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--surface-inset)",
  color: "var(--text-primary)",
};
