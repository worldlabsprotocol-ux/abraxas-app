"use client";
// FILE: components/partner/launchpad/PartnerSovereignTrustExecutionPanel.tsx

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { customerApplicationsHref } from "@/lib/account/customerApplicationsHref";
import type { PartnerTrustExecutionJourneyPhase } from "@/lib/partner/trustExecution/partnerTrustExecutionJourney";
import { trustExecutionAttemptMessage } from "@/lib/partner/trustExecution/trustExecutionRecoveryCopy";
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
  phase: PartnerTrustExecutionJourneyPhase;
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

type Operation = "load" | "start" | "execute";
type Failure = { message: string; code?: string; checkStatus?: boolean; access?: boolean };

const statusLabels: Record<PartnerTrustExecutionJourneyPhase, string> = {
  awaiting_holder_authorization: "Waiting for wallet approval",
  authorized_pending_execution: "Ready to run",
  executed: "Decision saved",
  expired: "Request expired",
  failed: "Check failed",
};

export function PartnerSovereignTrustExecutionPanel({ applicationId, partnerId }: { applicationId: string; partnerId?: string }) {
  const [wallet, setWallet] = useState("");
  const [journey, setJourney] = useState<Journey | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [operation, setOperation] = useState<Operation | null>(null);
  const lock = useRef<Operation | null>(null);
  const endpoint = `/api/launchpad/applications/${encodeURIComponent(applicationId)}/sovereign-trust-execution`;

  const run = useCallback(async (kind: Operation, id?: string, address?: string) => {
    if (lock.current) return;
    lock.current = kind;
    setOperation(kind);
    setFailure(null);
    try {
      const res = kind === "load"
        ? await fetch(`${endpoint}?challenge_id=${encodeURIComponent(id!)}`, { credentials: "include", cache: "no-store" })
        : await fetch(endpoint, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(kind === "execute"
            ? { execute: true, challenge_id: id }
            : { holder_wallet_address: address, solana_network: "devnet" }),
        });
      const data = await res.json() as {
        journey?: Journey;
        code?: string;
        independent_verification?: Journey["independent_verification"];
      };
      if (res.ok && data.journey?.challenge_id && (!id || data.journey.challenge_id === id)) {
        const next = data.journey;
        setJourney({ ...next, independent_verification: data.independent_verification ?? next.independent_verification });
        setChallengeId(next.challenge_id);
        if (kind === "start") {
          const url = new URL(window.location.href);
          url.searchParams.set("trust_app", applicationId);
          url.searchParams.set("trust_challenge", next.challenge_id);
          window.history.replaceState(window.history.state, "", url);
        }
        return;
      }

      if (res.status === 401 || (kind === "load" && [403, 404].includes(res.status))) {
        setJourney(null);
        setFailure({ message: "This request isn’t available with your current access. Open Applications to check your organization access.", code: data.code, access: true });
      } else if (kind === "start") {
        setFailure({ message: "We couldn’t start this request. Check the wallet address and your application access, then try again.", code: data.code });
      } else {
        setFailure({
          message: kind === "load" ? "We couldn’t load this request. Check its status again."
            : data.code && trustExecutionAttemptMessage(data.code) ||
              "We couldn’t confirm the decision. Check the saved request before trying to run it again.",
          code: data.code, checkStatus: true,
        });
      }
    } catch {
      setFailure({
        message: kind === "start" ? "We couldn’t confirm that the wallet request was created. Check your connection and try again."
          : "The connection was interrupted. Check the saved request before trying again.",
        checkStatus: kind !== "start",
      });
    } finally {
      lock.current = null;
      setOperation(null);
    }
  }, [applicationId, endpoint]);

  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const id = search.get("trust_challenge");
    if (search.get("trust_app") === applicationId && id) {
      setChallengeId(id);
      void run("load", id);
    }
  }, [applicationId, run]);

  const phase = journey?.phase;
  const check = journey?.independent_verification ? resolveIndependentVerification(journey.independent_verification) : null;
  const recoveryHref = partnerId
    ? "/account/applications?" + new URLSearchParams({ recover_application: applicationId, recover_partner: partnerId }) + "#workspace-applications"
    : "/account/applications#workspace-applications";
  const completed = phase === "executed" && Boolean(journey?.receipt_id);
  const canStart = !challengeId || phase === "expired";
  const busy = operation !== null;
  const status = operation === "load" ? "Checking saved request…" : operation === "start" ? "Creating wallet request…"
    : operation === "execute" ? "Running the check…" : failure?.access ? "Access required"
    : failure ? "Action interrupted" : phase ? statusLabels[phase] : "Draft";

  return (
    <ContentCard title="Run a sandbox check">
      <p>Ask the wallet holder to approve the request, then check the application’s rules and save a signed receipt.</p>
      <p role="status"><strong>{status}</strong></p>
      {failure && (
        <>
          <p role="alert">{failure.message}</p>
          {failure.code && <details><summary>Technical details</summary><code style={{ overflowWrap: "anywhere" }}>{failure.code}</code></details>}
        </>
      )}

      {failure?.access ? (
        <Btn href={recoveryHref} size="sm">Check application access</Btn>
      ) : failure?.checkStatus && challengeId ? (
        <Btn disabled={busy} onClick={() => void run("load", challengeId)}>Check saved request</Btn>
      ) : canStart ? (
        <>
          {phase === "expired" && <p>The wallet holder needs a new approval request.</p>}
          <label style={{ display: "grid", gap: "0.35rem", marginBottom: "0.75rem", fontSize: "0.875rem" }}>
            <span>Wallet to check (Solana devnet)</span>
            <input
              value={wallet}
              onChange={(event) => setWallet(event.target.value)}
              placeholder="Holder wallet address"
              style={{ padding: "0.55rem 0.75rem", minWidth: 0, borderRadius: 8, border: "1px solid var(--border)",
                background: "var(--surface-inset)", color: "var(--text-primary)" }}
            />
          </label>
          <Btn disabled={busy || !wallet.trim()} onClick={() => void run("start", undefined, wallet.trim())}>
            {phase === "expired" ? "Request new wallet approval" : "Request trust decision"}
          </Btn>
        </>
      ) : journey && phase === "awaiting_holder_authorization" ? (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          <Btn href={journey.holder_url} newTab>Open holder authorization</Btn>
          <Btn variant="secondary" disabled={busy} onClick={() => void run("load", journey.challenge_id)}>Refresh status</Btn>
        </div>
      ) : journey && phase === "authorized_pending_execution" && journey.authorization_ref ? (
        <Btn disabled={busy} onClick={() => void run("execute", journey.challenge_id)}>Execute signed decision</Btn>
      ) : challengeId && !completed && !busy ? (
        <Btn onClick={() => void run("load", challengeId)}>Check saved request</Btn>
      ) : null}

      {journey && completed && journey.receipt_id && (
        <>
          <p>{journey.decision_result === "approved" ? "Approved" : journey.decision_result === "denied" ? "Declined" : "Decision recorded"} · <code style={{ overflowWrap: "anywhere" }}>{journey.receipt_id}</code></p>
          <BuilderPortableReceiptExportPanel key={journey.receipt_id} receiptId={journey.receipt_id}
            launchpadContext={{ applicationId, challengeId: journey.challenge_id }} />
          <p><Link href={customerApplicationsHref({ organization: partnerId, application: applicationId })}>Find this application’s receipt history</Link></p>
          {check && (
            <details>
              <summary>Technical check details</summary>
              <p>{check.disclaimer ?? "Launchpad check details"}</p>
              <p>Signature authentic: {String(check.result.cryptographically_authentic)}
                {" · "}Acceptable: {check.result.currently_acceptable}</p>
            </details>
          )}
        </>
      )}
    </ContentCard>
  );
}
