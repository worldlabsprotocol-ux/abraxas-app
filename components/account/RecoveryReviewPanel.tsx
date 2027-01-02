"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Btn } from "@/components/redesign/ui";
import { ContentCard } from "@/components/redesign/RedesignContent";

type Request = {
  id: string;
  tenant: string;
  evidence_ref: string;
  expires_at: string;
  own_request: boolean;
  verified: boolean;
  already_reviewed: boolean;
  status: "pending" | "reviewed" | "rejected" | "expired" | "canceled";
  approvals: number;
};

const statuses: Record<Request["status"], string> = {
  pending: "Pending review", reviewed: "Two current approvals", rejected: "Rejected",
  expired: "Expired", canceled: "Canceled",
};

export function RecoveryReviewPanel({ workforce = false }: { workforce?: boolean }) {
  const endpoint = workforce ? "/api/admin/workforce" : "/api/account/organization-team";
  const [items, setItems] = useState<Request[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch(endpoint + "?view=recovery_review", { cache: "no-store", signal });
      const data = await res.json();
      if (!res.ok || !Array.isArray(data.requests)) throw Error();
      if (!signal?.aborted) { setItems(data.requests); setError(""); }
    } catch {
      if (!signal?.aborted) { setItems(null); setError("Recovery review is unavailable. Retry to check current access."); }
    }
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);

  async function decide(item: Request, action: "approve" | "reject") {
    if (!window.confirm(action === "approve" ? "Record your review approval? Ownership will not change." : "Reject this recovery request?")) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "review_" + action, invitation: item.id }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) throw Error(data.code === "evidence_unverified"
        ? "Evidence can no longer be verified. Approval was not recorded."
        : "The decision was not recorded. Check your reviewer access or the request status.");
      setMessage("Decision recorded. Ownership has not changed.");
      await refresh();
    } catch (failure) {
      const detail = failure instanceof Error ? failure.message : "Review is unavailable.";
      await refresh();
      setError(detail);
    } finally { setBusy(false); }
  }

  if (workforce && !items?.length && !error) return null;
  return <ContentCard id="recovery-review" title="Recovery requests">
      {!workforce && <p><Link href="/account/organizations#organization-team">Back to your organization team</Link></p>}
    <p>Two independent reviewers must approve the evidence. Emergency ownership changes are unavailable.</p>
    {!items && !error && <p role="status">Loading recovery requests…</p>}
    {items?.length === 0 && <p>No recovery requests to review right now.</p>}
    {error && <p role="alert">{error}{" "}<Btn size="sm" variant="secondary" onClick={() => void refresh()}>Refresh</Btn></p>}
    {message && <p role="status">{message}</p>}
    <ul style={{ overflowWrap: "anywhere" }}>{items?.map(item => <li key={item.id} style={{ marginBlock: "0.75rem" }}>
      <div>{item.tenant} · <code>{item.evidence_ref}</code></div>
      <div>{statuses[item.status]} · {item.verified ? "Independently verified evidence" : "Unverified evidence"} · {item.approvals} current approvals</div>
      <div>Expires {new Date(item.expires_at).toLocaleString()}</div>
      {!item.own_request && !item.already_reviewed && item.status === "pending" && <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
        <Btn size="sm" disabled={busy || !item.verified} onClick={() => void decide(item, "approve")}>Approve evidence review</Btn>
        <Btn size="sm" variant="secondary" disabled={busy} onClick={() => void decide(item, "reject")}>Reject request</Btn>
      </div>}
    </li>)}</ul>
  </ContentCard>;
}
