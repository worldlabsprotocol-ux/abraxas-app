"use client";

import { useEffect, useState } from "react";
import { Btn } from "@/components/redesign/ui";

type Handover = {
  id: string;
  owner_id: string;
  successor_id: string;
  reviewer_id: string | null;
  expires_at: string;
  approved_at: string | null;
  completed_at: string | null;
  canceled_at: string | null;
  invalidated_at?: string | null;
};


const messages: Record<string, string> = {
  denied: "Your current organization role does not allow this action.",
  handover_pending: "You already have a pending handover. Cancel it before starting another.",
  handover_unavailable: "This handover is no longer available. Check the participants’ access or start again.",
};

export function OrganizationOwnershipPanel({ partner, accountId, administrators, onChange, workforce = false }: {
  partner?: string;
  workforce?: boolean;
  accountId: string;
  administrators: string[];
  onChange: () => void;
}) {
  const endpoint = workforce ? "/api/admin/workforce" : "/api/account/organization-team";
  const title = workforce ? "Company ownership" : "Organization ownership";
  const [state, setState] = useState<{ handover_role: string; handovers: Handover[] } | null>(null);
  const [successor, setSuccessor] = useState("");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    setError("");
    void fetch(endpoint + "?view=ownership&partner=" + encodeURIComponent(partner ?? ""), {
      credentials: "same-origin", cache: "no-store", signal: controller.signal,
    }).then(async (response) => {
      if (!response.ok) throw Error("Ownership handover is unavailable.");
      const data = await response.json();
      if (!Array.isArray(data.handovers)) throw Error("Ownership handover is unavailable.");
      if (!controller.signal.aborted) setState(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Ownership handover is unavailable. Try again.");
    });
    return () => controller.abort();
  }, [endpoint, partner, version]);

  async function update(action: string, fields: object, confirmation: string) {
    if (!window.confirm(confirmation)) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partner, action: "ownership_" + action, ...fields }),
      });
      const data = await response.json();
      if (!response.ok || !data.ok) throw Error(messages[data.code] ?? "Could not update the handover. Try again.");
      setMessage(action === "complete" ? "Ownership transferred. The previous owner is now an administrator." : "Handover updated.");
      setVersion((current) => current + 1);
      onChange();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not update the handover.");
    } finally {
      setBusy(false);
    }
  }

  return <section style={{ overflowWrap: "anywhere" }} aria-label={title}>
    <h3>{title}</h3>
    <p>Transfer ownership to an active administrator. {workforce ? "A separate owner or Security reviewer must approve." : "Another owner or administrator must approve."} The successor must accept.</p>
    <p>If the owner is unavailable, use the independently reviewed recovery process. This screen requires an active owner to start a transfer.</p>
    {error && <p role="alert">{error}{" "}<Btn size="sm" variant="secondary" onClick={() => setVersion((n) => n + 1)}>Refresh status</Btn></p>}
    {message && <p role="status">{message}</p>}
    {state?.handover_role === "owner" && administrators.length > 0 && <form onSubmit={(event) => {
      event.preventDefault();
      void update("propose", { target: successor }, "Start a 24-hour ownership handover?");
    }} style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
      <label>Successor{" "}<select value={successor} onChange={(event) => setSuccessor(event.target.value)} required>
        <option value="">Select an administrator</option>
        {administrators.map((id) => <option key={id}>{id}</option>)}
      </select></label>
      <button className="abx-interactive" type="submit" disabled={busy || !successor}>Start handover</button>
    </form>}
    {state && <ul>{state.handovers.map((item) => {
      const expired = Date.parse(item.expires_at) <= Date.now();
      const open = !item.completed_at && !item.canceled_at && !item.invalidated_at && !expired;
      const participant = accountId === item.owner_id || accountId === item.successor_id;
      return <li key={item.id} style={{ marginBlock: "0.75rem" }}>
        <div>{item.owner_id} → {item.successor_id}</div>
        <div>{item.completed_at ? "Completed" : item.canceled_at ? "Canceled" : item.invalidated_at ? "Invalidated by a membership change" : expired ? "Expired" :
          item.approved_at ? "Approved. Waiting for successor acceptance." : "Waiting for independent approval"}</div>
        {open && <p>Expires {new Date(item.expires_at).toLocaleString()}</p>}
        {open && !participant && !item.approved_at && (!workforce || ["owner","security"].includes(state.handover_role)) &&
          <Btn size="sm" disabled={busy} onClick={() => void update("approve", { invitation: item.id }, "Approve this ownership handover?")}>Approve handover</Btn>}
        {open && accountId === item.successor_id && item.approved_at &&
          <Btn size="sm" disabled={busy} onClick={() => void update("complete", { invitation: item.id }, "Accept ownership? The current owner will become an administrator.")}>Accept ownership</Btn>}
        {open && participant &&
          <Btn size="sm" variant="secondary" disabled={busy} onClick={() => void update("cancel", { invitation: item.id }, "Cancel this ownership handover?")}>Cancel handover</Btn>}
      </li>;
    })}</ul>}
  </section>;
}
