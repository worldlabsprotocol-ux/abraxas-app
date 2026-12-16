"use client";

/**
 * Public Token Check — no wallet, auth, or builder category required.
 * Calls POST /api/token-trust-check/assess and reuses AssessmentReview /
 * EvidenceVerification. Does not claim investment safety or wallet identity.
 * Public fetches omit credentials so this surface cannot create or refresh sessions.
 */

import Link from "next/link";
import { useCallback, useId, useState, type FormEvent } from "react";
import { AssessmentReview } from "@/components/tokenTrustCheck/AssessmentReview";
import { EvidenceVerification } from "@/components/tokenTrustCheck/EvidenceVerification";
import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";
import { canonicalEvidenceJson } from "@/lib/tokenTrustCheck/evidenceDigestInput";
import { isValidSolanaMint } from "@/lib/tokenTrustCheck/mintAddress";
import { publicTokenCheckEvidencePoints } from "@/lib/tokenTrustCheck/publicTokenCheckSummary";
import styles from "./PublicTokenCheckPanel.module.css";

export const PUBLIC_TOKEN_CHECK_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

type PanelMode = "idle" | "checking" | "success" | "error";

function mapAssessError(status: number, body: { error?: string; decision?: string }): string {
  if (status === 400) return body.error ?? "Enter a valid Solana token mint address.";
  if (status === 404) return body.error ?? "No market evidence is available for this Solana mint.";
  if (status === 422) return body.error ?? "Could not confirm a finalized Solana mainnet mint. Check the address or retry.";
  if (status === 429) return "The assessment limit was reached. Try again shortly.";
  if (status === 503) {
    return body.error ?? "Live token assessment is temporarily unavailable. Try the recorded USDC demo, or retry shortly.";
  }
  if (status === 502) return body.error ?? "Market data is temporarily unavailable. Retry in a moment.";
  return body.error ?? "The assessment could not be retrieved. Check the mint and try again.";
}

export function PublicTokenCheckPanel({
  headingLevel = "h2",
  showPassportCue = false,
  compact = false,
}: {
  headingLevel?: "h1" | "h2";
  /** Keep false when the host page already has a Passport section (avoids competing CTAs). */
  showPassportCue?: boolean;
  compact?: boolean;
}) {
  const formId = useId();
  const TitleTag = headingLevel;
  const [mint, setMint] = useState("");
  const [mode, setMode] = useState<PanelMode>("idle");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(false);
  const [liveUnavailable, setLiveUnavailable] = useState(false);
  const [assessment, setAssessment] = useState<TokenAssessmentResponse>();
  const [isRecordedDemo, setIsRecordedDemo] = useState(false);

  const busy = mode === "checking";
  const latest = assessment?.portable_evidence;
  const evidencePoints = assessment ? publicTokenCheckEvidencePoints(assessment) : [];

  const resetResult = useCallback(() => {
    setAssessment(undefined);
    setIsRecordedDemo(false);
    setError("");
    setRetry(false);
    setMode("idle");
  }, []);

  const runAssess = useCallback(async (requestedMint: string) => {
    const trimmed = requestedMint.trim();
    if (!isValidSolanaMint(trimmed)) {
      setError("Enter a valid Solana token mint address.");
      setMode("error");
      setRetry(false);
      return;
    }

    setMode("checking");
    setError("");
    setRetry(false);
    setAssessment(undefined);
    setIsRecordedDemo(false);
    setLiveUnavailable(false);

    try {
      const response = await fetch("/api/token-trust-check/assess", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint: trimmed }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        decision?: string;
        success?: boolean;
      };

      if (!response.ok) {
        if (response.status === 503) setLiveUnavailable(true);
        setError(mapAssessError(response.status, body));
        setRetry(true);
        setMode("error");
        return;
      }

      const data = body as TokenAssessmentResponse;
      if (data.success !== true || typeof data.evidence?.digest !== "string") {
        throw new Error("invalid_assessment");
      }
      const entry = data.portable_evidence.evidence_manifest[0];
      if (
        data.mint !== trimmed
        || entry?.coingecko_contract_address !== trimmed
        || canonicalEvidenceJson(entry.assessment) !== canonicalEvidenceJson(data.assessment)
      ) {
        throw new Error("assessment_mismatch");
      }

      setAssessment(data);
      setIsRecordedDemo(false);
      setMint(trimmed);
      setMode("success");
    } catch {
      setRetry(true);
      setError("Could not verify a fresh observation for this token. Check your connection and try again.");
      setMode("error");
    }
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    await runAssess(mint);
  }

  async function onTryLiveUsdc() {
    if (busy) return;
    setMint(PUBLIC_TOKEN_CHECK_USDC_MINT);
    await runAssess(PUBLIC_TOKEN_CHECK_USDC_MINT);
  }

  async function onExploreRecordedUsdcDemo() {
    if (busy) return;
    setMode("checking");
    setError("");
    setRetry(false);
    setAssessment(undefined);
    setIsRecordedDemo(false);
    try {
      const packet = (await import("@/app/trade-edge/recorded-seeker-usdc.json")).default as {
        current: TokenAssessmentResponse["portable_evidence"] & {
          evidence_manifest: Array<TokenAssessmentResponse["portable_evidence"]["evidence_manifest"][number] & {
            assessment?: TokenAssessmentResponse["assessment"];
          }>;
        };
      };
      const current = packet.current;
      const entry = current.evidence_manifest[0];
      if (!entry?.assessment || !current.evidence_commitment?.digest) {
        throw new Error("recorded_invalid");
      }
      const recorded: TokenAssessmentResponse = {
        success: true,
        mint: current.mint_address,
        assessment: entry.assessment,
        evidence: {
          digest: current.evidence_commitment.digest,
          entry_count: current.evidence_commitment.entry_count,
          timestamp: current.evidence_commitment.computed_at,
        },
        portable_evidence: current,
        verification_options: {
          can_verify_evidence: true,
          receipt_issuance_status: "blocked",
        },
      };
      setAssessment(recorded);
      setIsRecordedDemo(true);
      setMint(current.mint_address);
      setMode("success");
    } catch {
      setError("The recorded USDC demo could not be loaded. Try again.");
      setRetry(true);
      setMode("error");
    }
  }

  return (
    <section
      id="token-check"
      className={styles.panel}
      aria-label="Abraxas Token Check"
      aria-busy={busy}
      data-testid="public-token-check"
    >
      {!compact ? (
        <>
          <p className={styles.eyebrow}>Independent verification</p>
          <TitleTag className={styles.title}>Know what you&apos;re trusting.</TitleTag>
          <p className={styles.lead}>
            Check any Solana token using verifiable evidence. No wallet required.
          </p>
        </>
      ) : (
        <>
          <p className={styles.eyebrow}>Token Check</p>
          <TitleTag className={styles.title}>Check a Solana token</TitleTag>
          <p className={styles.lead}>Paste a mint address. Inspect evidence. Connect a wallet only when you need Passport features.</p>
        </>
      )}

      <form className={styles.form} onSubmit={(event) => void onSubmit(event)} aria-describedby={`${formId}-hint`}>
        <label className={styles.field} htmlFor={`${formId}-mint`}>
          Solana token mint
          <input
            id={`${formId}-mint`}
            value={mint}
            required
            maxLength={44}
            disabled={busy}
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste token mint address…"
            data-testid="public-token-check-mint"
            onChange={(event) => {
              setMint(event.target.value);
              if (mode !== "checking") resetResult();
            }}
          />
        </label>
        <button
          className={styles.primary}
          type="submit"
          disabled={busy || mint.trim() === ""}
          data-testid="public-token-check-submit"
        >
          {busy ? "Checking…" : retry ? "Retry check" : "Check token"}
        </button>
      </form>
      <p id={`${formId}-hint`} className={styles.hint}>
        No wallet connection required for public checks. This action does not connect a wallet, create a Passport session, or grant authorization. Token inspection is not investment safety certification.
      </p>

      {!assessment ? (
        <div className={styles.example} data-testid="public-token-check-example">
          <div>
            <strong>USDC · Solana</strong>
            <p>
              {liveUnavailable
                ? "Live checks are unavailable here. You can still inspect a labeled recorded demo."
                : "Run a live public check on USDC, or open a clearly labeled recorded demo."}
            </p>
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={liveUnavailable ? styles.secondary : styles.primary}
              disabled={busy}
              onClick={() => void onTryLiveUsdc()}
              data-testid="public-token-check-try-usdc"
            >
              Try live USDC check
            </button>
            <button
              type="button"
              className={liveUnavailable ? styles.primary : styles.secondary}
              disabled={busy}
              onClick={() => void onExploreRecordedUsdcDemo()}
              data-testid="public-token-check-recorded-usdc"
            >
              Explore recorded USDC demo
            </button>
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className={styles.alert} data-testid="public-token-check-error">
          {error}
        </p>
      ) : null}
      {busy ? (
        <p role="status" className={styles.status}>
          Checking evidence…
        </p>
      ) : null}

      {assessment && latest ? (
        <article
          className={`${styles.result} ${isRecordedDemo ? styles.resultRecorded : ""}`}
          aria-label={isRecordedDemo ? "Recorded demo token check result" : "Live token check result"}
          data-testid="public-token-check-result"
          data-evidence-source={isRecordedDemo ? "recorded-demo" : "live"}
        >
          {isRecordedDemo ? (
            <p className={styles.recordedBanner} role="status" data-testid="public-token-check-recorded-notice">
              Recorded demo evidence — not a live assessment. These Seeker observations do not establish current conditions.
            </p>
          ) : (
            <p className={styles.liveBanner} role="status" data-testid="public-token-check-live-notice">
              Live observation from the public Token Check API.
            </p>
          )}
          <div className={styles.resultHead}>
            <h3 className={styles.resultTitle}>
              {latest.evidence_manifest[0]?.token_name || assessment.assessment.label || "Token assessment"}
            </h3>
            <p className={styles.resultStatus} role="status">
              <span className={styles.decisionLabel}>{assessment.assessment.label}</span>
              <span>{`${assessment.assessment.evidence_quality} evidence`}</span>
              <span>
                {isRecordedDemo
                  ? "Recorded demo · Unsigned"
                  : "Live · Unsigned assessment"}
              </span>
            </p>
          </div>
          <p className={styles.summary}>{assessment.assessment.summary}</p>
          {evidencePoints.length > 0 ? (
            <ul className={styles.evidencePoints} aria-label="Evidence-backed summary">
              {evidencePoints.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          ) : null}
          <p className={styles.disclaimer}>
            Observational evidence only — not token safety, issuer authorization, or investment suitability.
          </p>

          <details className={styles.details}>
            <summary>Technical details · full assessment</summary>
            <p className={styles.mintCode}>
              Mint <code>{latest.mint_address}</code>
            </p>
            <AssessmentReview assessment={assessment} mint={latest.mint_address} />
          </details>
          <details className={styles.details}>
            <summary>Technical details · verify evidence integrity</summary>
            <EvidenceVerification assessment={assessment} mint={latest.mint_address} />
          </details>

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondary}
              disabled={busy}
              onClick={() => {
                resetResult();
                setMint("");
              }}
              data-testid="public-token-check-another"
            >
              Check another token
            </button>
            {showPassportCue ? (
              <Link className={styles.secondary} href="/passport" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
                Open Passport
              </Link>
            ) : null}
          </div>
        </article>
      ) : null}

      {showPassportCue && !assessment ? (
        <p className={styles.passportNote}>
          Wallet connection unlocks Passport features when you need them.{" "}
          <Link href="/passport">Your Passport</Link>
        </p>
      ) : null}
    </section>
  );
}
