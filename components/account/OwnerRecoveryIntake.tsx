"use client";

import { useCallback, useEffect, useState } from "react";
import { Btn } from "@/components/redesign/ui";

type Recovery = { id: string; evidence_ref: string; status: string; expires_at: string };

export function OwnerRecoveryIntake({ partner }: { partner?: string }) {
  const endpoint = partner ? "/api/account/organization-team" : "/api/admin/workforce";
  const [requests, setRequests] = useState<Recovery[] | null>(null);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch(endpoint + "?view=recovery" + (partner ? "&partner=" + encodeURIComponent(partner) : ""),
        { cache: "no-store", signal });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.requests)) throw Error();
      if (!signal?.aborted) { setRequests(data.requests); setError(""); }
    } catch {
      if (!signal?.aborted) { setRequests(null); setError("Recovery requests are unavailable. Check your role or retry."); }
    }
  }, [endpoint, partner]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function mutate(action: string, fields: object) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partner, action, ...fields }) });
      const data = await response.json();
      if (!response.ok || !data.ok) throw Error(data.code === "recovery_pending"
        ? "You already have an open recovery request." : "Could not update the request. Refresh its status and try again.");
      setReference("");
      setNotice(action === "recovery_submit" ? "Request recorded. Ownership has not changed." : "Request canceled.");
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Recovery is unavailable.");
    } finally { setBusy(false); }
  }

  return <section aria-label="Recover organization ownership" style={{ overflowWrap: "anywhere" }}>
    <h3>Recover access when the owner is unavailable</h3>
    <p>Enter the reference number for evidence held outside Abraxas. Keep document contents, credentials, and personal information private.</p>
    <p>An independent reviewer must check the evidence before ownership can change. This request records the next step for your team.</p>
    {error && <p role="alert">{error}{" "}<Btn size="sm" variant="secondary" onClick={() => void load()}>Refresh requests</Btn></p>}
    {notice && <p role="status">{notice}</p>}
    {requests && <>
      <form onSubmit={event => { event.preventDefault(); void mutate("recovery_submit", { target: reference.trim() }); }}
        style={{ display: "flex", alignItems: "end", flexWrap: "wrap", gap: "0.5rem" }}>
        <label style={{ display: "grid" }}>Evidence reference
          <input required pattern="[A-Za-z0-9][A-Za-z0-9._:\-]{2,127}" maxLength={128} value={reference}
            onChange={event => setReference(event.target.value)} autoComplete="off" />
        </label>
        <button type="submit" className="abx-interactive" disabled={busy || requests.some(r => r.status === "awaiting_independent_evidence")}>
          Record recovery request
        </button>
      </form>
      <ul>{requests.map(request => <li key={request.id} style={{ marginBlock: "0.5rem" }}>
        <code translate="no" className="notranslate">{request.evidence_ref}</code>{" · "}
        {request.status === "awaiting_independent_evidence" ? "Awaiting independent evidence and reviewers"
          : request.status === "expired" ? "Expired" : "Canceled"}
        {" · "}{new Date(request.expires_at).toLocaleString()}
        {request.status === "awaiting_independent_evidence" && <div>
          <Btn size="sm" variant="secondary" disabled={busy}
            onClick={() => void mutate("recovery_cancel", { invitation: request.id })}>Cancel recovery request</Btn>
        </div>}
      </li>)}</ul>
    </>}
  </section>;
}
