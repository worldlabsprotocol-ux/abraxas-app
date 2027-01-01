"use client";
// FILE: components/partner/launchpad/PartnerSovereignTrustExecutionPanel.tsx

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ContentCard } from "@/components/redesign/RedesignContent";
import { Btn } from "@/components/redesign/ui";
import { BuilderPortableReceiptExportPanel } from "@/components/developers/BuilderPortableReceiptExportPanel";

type IndependentVerificationView =
  | { currently_acceptable?: string; cryptographically_authentic?: boolean }
  | {
      scope?: string;
      disclaimer?: string;
      result?: { currently_acceptable?: string; cryptographically_authentic?: boolean };
    };

function resolveIndependentVerification(iv: IndependentVerificationView): {
  disclaimer: string | null;
  result: { currently_acceptable?: string; cryptographically_authentic?: boolean };
} {
  if ("result" in iv && iv.result) {
    return { disclaimer: iv.disclaimer ?? null, result: iv.result };
  }
  const flat = iv as { currently_acceptable?: string; cryptographically_authentic?: boolean };
  return { disclaimer: null, result: flat };
}

type Journey = {
  phase: string;
  challenge_id: string;
  correlation_id: string;
  holder_url: string;
  holder_wallet_address: string;
  authorization_ref: string | null;
  receipt_id: string | null;
  decision_result: string | null;
  evidence_mode: string | null;
  independent_verification_material?: unknown;
  independent_verification?: IndependentVerificationView;
};

export function PartnerSovereignTrustExecutionPanel({ applicationId }: { applicationId: string }) {
  const [wallet, setWallet] = useState("");
  const [journey, setJourney] = useState<Journey | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const poll = useCallback(async (challengeId: string) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        `/api/launchpad/applications/${applicationId}/sovereign-trust-execution?challenge_id=${encodeURIComponent(challengeId)}`,
        { credentials: "include", cache: "no-store" },
      );
      const data = await res.json() as { ok?: boolean; journey?: Journey; error?: string };
      if (res.ok && data.journey?.challenge_id === challengeId) {
        setJourney(data.journey);
      } else {
        setJourney(null);
        setError("We couldn’t open this request. Check your application access and try again.");
      }
    } catch {
      setError("Could not load journey status. Reload this page to retry.");
    } finally {
      setBusy(false);
    }
  }, [applicationId]);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const challengeId = search.get("trust_challenge");
    if (search.get("trust_app") === applicationId && challengeId) void poll(challengeId);
  }, [applicationId, poll]);

  const start = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/launchpad/applications/${applicationId}/sovereign-trust-execution`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ holder_wallet_address: wallet.trim(), solana_network: "devnet" }),
      });
      const data = await res.json() as { ok?: boolean; journey?: Journey; code?: string; error?: string };
      if (!res.ok || !data.journey) {
        setError("We couldn’t start this request. Check the wallet address and your application access, then try again.");
        return;
      }
      setJourney(data.journey);
      const url = new URL(window.location.href);
      url.searchParams.set("trust_app", applicationId);
      url.searchParams.set("trust_challenge", data.journey.challenge_id);
      window.history.replaceState(window.history.state, "", url);
    } catch {
      setError("Could not start trust execution. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }, [applicationId, wallet]);

  const execute = useCallback(async () => {
    if (!journey?.challenge_id) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/launchpad/applications/${applicationId}/sovereign-trust-execution`, {
        method: "POST",
        credentials: "include",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ execute: true, challenge_id: journey.challenge_id }),
      });
      const data = await res.json() as {
        ok?: boolean;
        journey?: Journey;
        independent_verification?: Journey["independent_verification"];
        code?: string;
        error?: string;
      };
      if (!res.ok || !data.journey) {
        setError("We couldn’t confirm a decision. Refresh the request status before trying again.");
        return;
      }
      setJourney({
        ...data.journey,
        independent_verification: data.independent_verification ?? data.journey.independent_verification,
      });
    } catch {
      setError("Could not confirm execution. Refresh status before retrying.");
    } finally {
      setBusy(false);
    }
  }, [applicationId, journey?.challenge_id]);

  return (
    <ContentCard title="Run a sandbox check">
      <p style={{ marginTop: 0, color: "var(--text-secondary)", lineHeight: 1.6, fontSize: "0.875rem" }}>
        Ask the wallet holder to approve the request, then run the check to save a signed receipt.
      </p>

      <label style={{ display: "grid", gap: "0.35rem", marginBottom: "0.75rem", fontSize: "0.875rem" }}>
        <span>Wallet to check (Solana devnet)</span>
        <input
          value={wallet}
          onChange={(e) => setWallet(e.target.value)}
          placeholder="Holder wallet address"
          style={{
            padding: "0.55rem 0.75rem",
            minWidth: 0,
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--surface-inset)",
            color: "var(--text-primary)",
          }}
        />
      </label>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", marginBottom: "1rem" }}>
        <Btn disabled={busy || !wallet.trim()} onClick={() => void start()}>
          Request trust decision
        </Btn>
        {journey?.challenge_id && (
          <Btn variant="secondary" disabled={busy} onClick={() => void poll(journey.challenge_id)}>
            Refresh status
          </Btn>
        )}
        {journey?.authorization_ref && journey.phase !== "executed" && (
          <Btn disabled={busy} onClick={() => void execute()}>
            Execute signed decision
          </Btn>
        )}
      </div>

      {error && <p role="alert" style={{ color: "var(--danger, #f87171)", fontSize: "0.875rem" }}>{error}</p>}

      {journey && (
        <dl style={{ fontSize: "0.8125rem", display: "grid", gap: "0.35rem" }}>
          <div><dt>Status</dt><dd>{journey.phase === "executed" ? "Decision saved" : journey.authorization_ref ? "Wallet approved" : journey.phase === "expired" ? "Request expired" : "Waiting for wallet approval"}</dd></div>
          <div>
            <dt>Holder link</dt>
            <dd>
              <Link href={journey.holder_url} target="_blank" rel="noreferrer">
                Open holder authorization
              </Link>
            </dd>
          </div>
          {journey.receipt_id && (
            <div><dt>Receipt</dt><dd style={{ overflowWrap: "anywhere" }}>{journey.receipt_id}</dd></div>
          )}
          {journey.independent_verification && (
            <div>
              <dt>Illustrative verifier (Launchpad)</dt>
              <dd>
                {(() => {
                  const { disclaimer, result } = resolveIndependentVerification(
                    journey.independent_verification!,
                  );
                  return (
                    <>
                      {disclaimer && (
                        <p style={{ margin: "0 0 0.35rem", color: "var(--text-secondary)" }}>{disclaimer}</p>
                      )}
                      authentic={String(result.cryptographically_authentic)} · acceptable=
                      {result.currently_acceptable}
                    </>
                  );
                })()}
              </dd>
            </div>
          )}
        </dl>
      )}
      {journey?.phase === "executed" && journey.receipt_id && (
        <BuilderPortableReceiptExportPanel
          key={journey.receipt_id}
          receiptId={journey.receipt_id}
          launchpadContext={{ applicationId, challengeId: journey.challenge_id }}
        />
      )}
    </ContentCard>
  );
}
