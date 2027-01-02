"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Btn } from "@/components/redesign/ui";
import { BuilderPortableReceiptExportPanel } from "@/components/developers/BuilderPortableReceiptExportPanel";
import { PARTNER_TRUST_EXECUTION_ACTION } from "@/lib/partner/trustExecution/constants";
import type { CustomerReceiptPage } from "@/lib/partner/trustExecution/customerReceiptHistory";

const decisions = { approved: "Approved", denied: "Declined", manual_review: "Review required" };
const statuses = { recorded: "Saved", expired: "Expired", revoked: "Revoked" };

export function CustomerReceiptHistory({ partnerId, applicationId }: { partnerId: string; applicationId: string }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const cursor = cursors.at(-1);
  const history = useQuery({
    queryKey: ["customer-receipt-history", partnerId, applicationId, cursor],
    queryFn: async ({ signal }): Promise<CustomerReceiptPage> => {
      const params = new URLSearchParams({ view: "receipts" });
      if (cursor) params.set("cursor", cursor);
      const response = await fetch(`/api/launchpad/applications/${encodeURIComponent(applicationId)}/activity?${params}`, {
        cache: "no-store", signal,
      });
      if ([401, 403, 404].includes(response.status)) throw new Error("access_changed");
      if (!response.ok) throw new Error("history_unavailable");
      const data = await response.json() as CustomerReceiptPage & { ok?: boolean };
      if (!data.ok || !Array.isArray(data.receipts)) throw new Error("history_unavailable");
      return data;
    },
    retry: false,
    gcTime: 0,
  });

  return (
    <section aria-label="Receipt history" style={{ minWidth: 0, overflowWrap: "anywhere" }}>
      <h4>Receipt history</h4>
      {history.isPending && <p role="status">Loading saved receipts…</p>}
      {history.isError && (
        <>
          <p role="alert">{history.error.message === "access_changed"
            ? "You don’t have access to this application’s receipts. Check your active organization."
            : "Receipt history is unavailable. Try again in a moment."}</p>
          <Btn size="sm" variant="secondary" onClick={() => void history.refetch()}>Retry receipt history</Btn>
        </>
      )}
      {history.isSuccess && (
        <>
          {history.data.receipts.length === 0 ? <p>No saved receipts on this page. A receipt appears after an action has been recorded.</p> : (
            <>
              <p>A saved receipt records what happened. Check it again before relying on it.</p>
              <ul style={{ paddingInlineStart: "1.25rem", display: "grid", gap: "0.75rem" }}>
                {history.data.receipts.map(receipt => {
                  const open = selected === receipt.id;
                  const workspace = new URLSearchParams({
                    app: applicationId, view: "test", trust_app: applicationId, trust_challenge: receipt.challenge_id,
                  });
                  return (
                    <li key={receipt.id}>
                      <strong>{decisions[receipt.decision]}</strong>
                      {" · "}{receipt.environment === "sandbox" ? "Sandbox" : "Production"}
                      {" · "}{statuses[receipt.status]}
                      <div>
                        {receipt.action === PARTNER_TRUST_EXECUTION_ACTION ? "Application policy check" : "Recorded decision"}{" · "}
                        <time dateTime={receipt.recorded_at}>{new Date(receipt.recorded_at).toLocaleString(document.documentElement.lang || undefined)}</time>
                      </div>
                      <button type="button" aria-expanded={open} onClick={() => setSelected(open ? null : receipt.id)}>
                        {open ? "Hide receipt details" : "Open receipt"}
                      </button>
                      {open && (
                        <div>
                          <details><summary>Receipt reference</summary><p><code className="notranslate" translate="no">{receipt.id}</code></p></details>
                          <Link className="abx-brand-text-link" href={`/developers/launchpad?${workspace}`}>Open the original check in Launchpad</Link>
                          <BuilderPortableReceiptExportPanel
                            receiptId={receipt.id}
                            launchpadContext={{ applicationId, challengeId: receipt.challenge_id }}
                          />
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          {(cursors.length > 0 || history.data.next_cursor) && (
            <nav aria-label="Receipt history pages" style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
              {cursors.length > 0 && <Btn size="sm" variant="secondary" onClick={() => {
                setSelected(null);
                setCursors(previous => previous.slice(0, -1));
              }}>Newer receipts</Btn>}
              {history.data.next_cursor && <Btn size="sm" variant="secondary" onClick={() => {
                const next = history.data.next_cursor;
                if (!next) return;
                setSelected(null);
                setCursors(previous => [...previous, next]);
              }}>Older receipts</Btn>}
            </nav>
          )}
        </>
      )}
    </section>
  );
}
