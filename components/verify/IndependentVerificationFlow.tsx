"use client";
// FILE: components/verify/IndependentVerificationFlow.tsx
// Default /verify experience — plain language, two choices, no tab maze.

import Link from "next/link";
import { fetchBuilderPortableExport } from "@/lib/developers/builderPortableReceiptExport";
import styles from "./IndependentVerificationFlow.module.css";
import { useCallback, useEffect, useId, useState } from "react";
import { Btn } from "@/components/redesign/ui";
import { StatusBanner } from "@/components/ui/StatusBanner";
import type { IndependentVerificationResult } from "@abraxas/independent-verifier";
import type { PortableVerificationBundle } from "@/lib/partner/portableIndependentVerification/buildPortableVerificationBundle";
import {
  OFFLINE_INDEPENDENT_VERIFICATION_NOTE,
  type PlainResultSummary,
  type PlainVerificationVerdict,
} from "@/lib/partner/portableIndependentVerification/plainVerificationSummary";
import {
  INDEPENDENT_VERIFY_ENTRY_COPY,
  INDEPENDENT_VERIFY_PASTE_COPY,
  VERIFICATION_FIRST_PARTNER_PATH,
} from "@/lib/integrate/partnerJourney";
import { CustomerJourneyNav } from "@/components/account/CustomerJourneyNav";
import { VerificationFirstPartnerPathCard } from "@/components/verify/VerificationFirstPartnerPathCard";

const FONT = "'Inter',system-ui,sans-serif";

type VerifyPayload = {
  ok: boolean;
  scenario?: string;
  plain: PlainResultSummary;
  verification: IndependentVerificationResult;
  offline_verification_note?: string;
};

const VERDICT_TONE: Record<
  PlainVerificationVerdict,
  "success" | "pending" | "error"
> = {
  Valid: "success",
  "Needs fresh status": "pending",
  "Wrong audience": "error",
  Revoked: "error",
  "Not valid": "error",
};

function VerdictHero({ plain, teaching }: { plain: PlainResultSummary; teaching: boolean }) {
  return (
    <header className={styles.hero} data-tone={VERDICT_TONE[plain.verdict]} role="status">
      <span className={styles.kicker}>{teaching ? "Hosted teaching receipt" : "Hosted receipt check"}</span>
      <h1>{plain.verdict}</h1>
      <p>{plain.whatThisMeans}</p>
    </header>
  );
}

function ReceiptChecks({ verification }: { verification: IndependentVerificationResult }) {
  const checks = [
    ["payload_integrity", "Receipt integrity"],
    ["receipt_signature", "Receipt signature"],
    ["issuer_current_authorization", "Issuer authorization"],
    ["policy_audience", "Policy and audience"],
    ["signed_status_evidence", "Signed status"],
    ["current_acceptability", "Current acceptability"],
    ["application_binding", "Application binding"],
    ["evidence_commitment", "Evidence commitment"],
  ] as const;
  const labels = { pass: "Passed", fail: "Failed", blocked: "Blocked", skipped: "Skipped" } as const;
  return (
    <section className={styles.checks} aria-label="Receipt checks">
      <h2>Receipt checks</h2>
      {checks.map(([id, title]) => {
        const phase = verification.phases.find(item => item.id === id);
        return phase ? (
          <details key={id} className={styles.check}>
            <summary><span>{title}</span><span data-check-status={phase.status}>{labels[phase.status]}</span></summary>
            <p>{phase.detail}</p>
          </details>
        ) : (
          <div key={id} className={styles.missing}><span>{title}</span><span>Not reported</span></div>
        );
      })}
    </section>
  );
}

function PhaseList({ verification }: { verification: IndependentVerificationResult }) {
  return (
    <ul style={{ margin: "0.5rem 0 0", padding: 0, listStyle: "none", display: "grid", gap: "0.4rem" }}>
      {verification.phases.map((phase) => (
        <li key={phase.id} style={{ fontFamily: FONT, fontSize: "0.76rem", color: "var(--text-secondary)", lineHeight: 1.45 }}>
          <strong style={{ color: "var(--text-primary)" }}>{phase.id.replace(/_/g, " ")}</strong>
          {" — "}
          {phase.status}
          {": "}
          {phase.detail}
        </li>
      ))}
    </ul>
  );
}

function SummaryBlock({ label, value }: { label: string; value: string }) {
  return (
    <section>
      <h2
        style={{
          fontFamily: FONT,
          fontSize: "0.7rem",
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.06em",
          color: "var(--text-muted)",
          margin: "0 0 0.35rem",
        }}
      >
        {label}
      </h2>
      <p
        style={{
          fontFamily: FONT,
          fontSize: "clamp(0.9rem, 2.5vw, 0.95rem)",
          color: "var(--text-primary)",
          margin: 0,
          lineHeight: 1.55,
        }}
      >
        {value}
      </p>
    </section>
  );
}

type Step = "choose" | "paste" | "result";

export function IndependentVerificationFlow({ receiptId, launchpadHref }: { receiptId?: string; launchpadHref?: string } = {}) {
  const advancedId = useId();
  const [hydrated, setHydrated] = useState(false);
  const [demoReady, setDemoReady] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [step, setStep] = useState<Step>("choose");
  const [result, setResult] = useState<{
    plain: PlainResultSummary;
    verification: IndependentVerificationResult;
    offlineNote?: string;
    teaching: boolean;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const [pasteRaw, setPasteRaw] = useState("");
  const [tradeEdgeSignal, setTradeEdgeSignal] = useState(false);

  useEffect(() => {
    setHydrated(true);
    if (receiptId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/developers/verification-first/demo", { cache: "no-store" });
        const json = (await res.json()) as { ok: boolean };
        if (!res.ok || !json.ok) throw new Error("demo_unavailable");
        if (!cancelled) setDemoReady(true);
      } catch {
        if (!cancelled) setLoadError("Demo example is not available right now.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [receiptId]);

  const applyPayload = useCallback((json: VerifyPayload, teaching: boolean) => {
    setResult({
      plain: json.plain,
      verification: json.verification,
      offlineNote: json.offline_verification_note,
      teaching,
    });
    setStep("result");
    setErr(null);
  }, []);

  const runDemo = useCallback(async () => {
    if (running) return;
    setRunning(true);
    setErr(null);
    setResult(null);
    setStep("result");
    try {
      const res = await fetch("/api/developers/verification-first/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "valid" }),
      });
      const json = (await res.json()) as VerifyPayload & { ok: boolean };
      if (!res.ok || !json.ok || !json.plain) throw new Error("verify_failed");
      applyPayload(json, true);
    } catch {
      setStep("choose");
      setErr("Could not reach the verification service. Check your connection and try again.");
    } finally {
      setRunning(false);
    }
  }, [applyPayload, running]);

  const runExample = useCallback(async (scenario: string) => {
    if (running) return;
    setRunning(true);
    setErr(null);
    setResult(null);
    setStep("result");
    try {
      const res = await fetch("/api/developers/verification-first/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario }),
      });
      const json = (await res.json()) as VerifyPayload & { ok: boolean };
      if (!res.ok || !json.ok || !json.plain) throw new Error("verify_failed");
      applyPayload(json, true);
    } catch {
      setStep("choose");
      setErr("Example could not run. Try again.");
    } finally {
      setRunning(false);
    }
  }, [applyPayload, running]);

  const loadTeachingSample = useCallback(async () => {
    setTradeEdgeSignal(false);
    if (running) return;
    setRunning(true);
    setErr(null);
    setPasteHint(null);
    try {
      const res = await fetch(VERIFICATION_FIRST_PARTNER_PATH.syntheticBundleHref, { cache: "no-store" });
      const json = (await res.json()) as { ok?: boolean; bundle?: PortableVerificationBundle };
      if (!res.ok || !json.bundle) throw new Error("sample_unavailable");
      setPasteRaw(JSON.stringify(json.bundle, null, 2));
      setPasteHint(INDEPENDENT_VERIFY_PASTE_COPY.sampleLoadedHint);
    } catch {
      setErr(INDEPENDENT_VERIFY_PASTE_COPY.errors.sampleLoadFailed);
    } finally {
      setRunning(false);
    }
  }, [running]);

  const verifyBundle = useCallback(async (bundle: unknown) => {
    const res = await fetch("/api/developers/verification-first/verify-bundle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bundle }),
    });
    const json = (await res.json()) as VerifyPayload & { error?: string };
    return { ok: res.ok && json.ok && Boolean(json.plain), json };
  }, []);

  const loadSavedReceipt = async (check = false) => {
    if (!receiptId || running) return;
    setRunning(true);
    setErr(null);
    setPasteHint(null);
    try {
      const outcome = await fetchBuilderPortableExport(receiptId);
      if (!outcome.ok) {
        setErr(outcome.error === "receipt_not_found"
          ? "No portable decision receipt was found for this ID. Check the ID or paste an exported issuer bundle. Launchpad harness receipts can be checked in Launchpad."
          : "This receipt’s portable bundle could not be loaded. Retry or paste an exported copy.");
        return;
      }
      if (check) {
        setStep("result");
        const { ok, json } = await verifyBundle(outcome.bundle);
        if (ok) applyPayload(json, false);
        else {
          setStep("choose");
          setErr("We couldn’t check this receipt. Try again or open the receipt file for an independent check.");
        }
        return;
      }
      setTradeEdgeSignal(false);
      setPasteRaw(JSON.stringify(outcome.bundle, null, 2));
      setPasteHint("Receipt loaded. Run the verification checks to see its current status.");
      setStep("paste");
    } catch {
      setStep("choose");
      setErr("The receipt check could not finish. Check your connection and try again.");
    } finally {
      setRunning(false);
    }
  };

  const runPaste = useCallback(async () => {
    setTradeEdgeSignal(false);
    if (running) return;
    setRunning(true);
    setErr(null);
    setPasteHint(null);
    setResult(null);
    try {
      const trimmed = pasteRaw.trim();
      if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
        setErr(INDEPENDENT_VERIFY_PASTE_COPY.errors.notJson);
        return;
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(pasteRaw);
      } catch {
        setErr(INDEPENDENT_VERIFY_PASTE_COPY.errors.notJson);
        return;
      }
      if (parsed && typeof parsed === "object" && "rule_version" in parsed &&
          typeof parsed.rule_version === "string" && /^abraxas-trade-edge-v\d+(?:\.\d+)*$/.test(parsed.rule_version)) {
        setTradeEdgeSignal(true);
        return;
      }
      setStep("result");
      const { ok, json } = await verifyBundle(parsed);
      if (!ok) {
        const code = json.error ?? "invalid_bundle";
        setStep("paste");
        if (code === "invalid_json" || code === "invalid_portable_bundle") {
          setErr(INDEPENDENT_VERIFY_PASTE_COPY.errors.incompleteBundle);
        } else if (code === "missing_trust_anchor") {
          setErr(INDEPENDENT_VERIFY_PASTE_COPY.errors.missingTrust);
        } else {
          setErr(INDEPENDENT_VERIFY_PASTE_COPY.errors.verifyFailed);
        }
        return;
      }
      applyPayload(json, pasteHint === INDEPENDENT_VERIFY_PASTE_COPY.sampleLoadedHint);
    } catch {
      setStep("paste");
      setErr("Could not reach the receipt verifier. Your paste is still here. Try again when connected.");
    } finally {
      setRunning(false);
    }
  }, [applyPayload, pasteHint, pasteRaw, running, verifyBundle]);

  const reset = () => {
    setTradeEdgeSignal(false);
    setResult(null);
    setErr(null);
    setPasteHint(null);
    setStep("choose");
    setPasteRaw("");
  };

  const openPaste = () => {
    setTradeEdgeSignal(false);
    setErr(null);
    setPasteHint(null);
    setStep("paste");
  };

  return (
    <div style={{ display: "grid", gap: "1.15rem", maxWidth: 640, width: "100%", minWidth: 0, overflowWrap: "anywhere" }}>
      <CustomerJourneyNav current="verify" launchpadHref={launchpadHref} />
      {launchpadHref ? <Link href={launchpadHref} className="abx-brand-text-link">Back to this application in Launchpad</Link> : null}
      {step !== "result" && (
        <header>
          <h1
            style={{
              fontFamily: FONT,
              fontSize: "clamp(1.4rem, 4vw, 1.75rem)",
              fontWeight: 800,
              letterSpacing: "-0.03em",
              color: "var(--text-primary)",
              margin: "0 0 0.5rem",
              lineHeight: 1.2,
            }}
          >
            {INDEPENDENT_VERIFY_ENTRY_COPY.title}
          </h1>
          <p style={{ fontFamily: FONT, fontSize: "0.9rem", color: "var(--text-secondary)", margin: 0, lineHeight: 1.55 }}>
            {INDEPENDENT_VERIFY_ENTRY_COPY.subline}
          </p>
        </header>
      )}

      {receiptId && step === "choose" && (
        <div style={{ overflowWrap: "anywhere" }}>
          <p>Check the saved receipt using the evidence included with it. For independent verification, use a trust source you obtained separately.</p>
          <Btn size="md" disabled={!hydrated || running} onClick={() => void loadSavedReceipt(true)}>
            {running ? "Checking receipt…" : "Check saved receipt"}
          </Btn>
          <details style={{ marginTop: "0.65rem" }}>
            <summary>Receipt details</summary>
            <p><code translate="no" className="notranslate">{receiptId}</code></p>
          </details>
          <Btn size="sm" variant="secondary" disabled={!hydrated || running} onClick={() => void loadSavedReceipt()}>
            {running ? "Loading receipt…" : "Load saved receipt"}
          </Btn>
        </div>
      )}

      {running && step === "result" && !result && (
        <StatusBanner tone="info" title="Checking receipt…" loading>
          Running verification with the supplied evidence.
        </StatusBanner>
      )}

      {step === "choose" && !result && !running && !receiptId && (
        <div style={{ display: "grid", gap: "0.65rem" }}>

          <Btn size="md" onClick={openPaste}>Open a receipt file</Btn>
          <details>
            <summary>Teaching example</summary>
            <p>Practice with a sample receipt made for learning.</p>
            {loadError && <p role="status">{loadError}</p>}
            <Btn size="sm" variant="secondary" disabled={!demoReady} onClick={() => void runDemo()}>
              {INDEPENDENT_VERIFY_ENTRY_COPY.useDemoLabel}
            </Btn>
          </details>
        </div>
      )}

      {step === "paste" && !result && (
        <div style={{ display: "grid", gap: "0.65rem" }}>
          <p style={{ fontFamily: FONT, fontSize: "0.82rem", color: "var(--text-secondary)", margin: 0, lineHeight: 1.5 }}>
            Choose the receipt file you downloaded or paste its contents below. You don’t need a wallet or an account.
          </p>
          <label style={{ display: "grid", gap: "0.35rem", minWidth: 0 }}>
            Receipt file
            <input type="file" accept=".json,application/json" disabled={running}
              style={{ maxWidth: "100%" }}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                if (!file) return;
                event.currentTarget.value = "";
                setPasteHint(null);
                setTradeEdgeSignal(false);
                setErr(null);
                if (file.size > 5 * 1024 * 1024) {
                  setErr("Choose a receipt file smaller than 5 MB.");
                  return;
                }
                setRunning(true);
                void file.text().then(content => setPasteRaw(content))
                  .catch(() => setErr("We couldn’t open that file. Try selecting it again."))
                  .finally(() => setRunning(false));
              }} />
          </label>
          <details>
            <summary>Technical format and teaching samples</summary>
            <p
              style={{
                fontFamily: FONT,
                fontSize: "0.72rem",
                fontWeight: 600,
                color: "var(--text-muted)",
                margin: "0 0 0.35rem",
              }}
            >
              {INDEPENDENT_VERIFY_PASTE_COPY.exampleCaption}
            </p>
            <pre
              aria-hidden
              style={{
                margin: 0,
                padding: "0.65rem 0.75rem",
                borderRadius: 10,
                border: "1px solid var(--border)",
                background: "var(--surface)",
                fontFamily: "ui-monospace, monospace",
                fontSize: "0.68rem",
                color: "var(--text-muted)",
                lineHeight: 1.45,
                overflowX: "auto",
                whiteSpace: "pre-wrap",
              }}
            >
              {INDEPENDENT_VERIFY_PASTE_COPY.exampleJson}
            </pre>
          </details>
          {err && (
            <div id="paste-bundle-error"><StatusBanner tone="error" title="We couldn’t check this receipt">
              {err}
            </StatusBanner></div>
          )}
          {pasteHint && !err && (
            <StatusBanner tone="info" title="Sample ready">
              {pasteHint}
            </StatusBanner>
          )}
          {tradeEdgeSignal && (
            <StatusBanner tone="info" title="Use Trade Edge for this signal">
              This file contains a token comparison. Open <Link href="/trade-edge" className="abx-brand-text-link">Trade Edge</Link> and import the original file to verify it in your browser.
            </StatusBanner>
          )}
          <textarea
            translate="no"
            className="notranslate"
            aria-label="Receipt file contents"
            value={pasteRaw}
            onChange={(e) => {
              setPasteRaw(e.target.value);
              setPasteHint(null);
              if (tradeEdgeSignal) setTradeEdgeSignal(false);
              if (err) setErr(null);
            }}
            placeholder="Or paste the receipt file contents here"
            rows={7}
            disabled={running}
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? "paste-bundle-error" : undefined}
            style={{
              width: "100%",
              boxSizing: "border-box",
              fontFamily: "ui-monospace, monospace",
              fontSize: "0.72rem",
              padding: "0.75rem",
              borderRadius: 10,
              border: err ? "1px solid rgba(239,68,68,0.55)" : "1px solid var(--border)",
              background: "var(--surface-inset)",
              color: "var(--text-primary)",
            }}
          />
          <Btn size="md" variant="primary" disabled={running || !pasteRaw.trim()} onClick={() => void runPaste()}>
            {running ? "Checking…" : INDEPENDENT_VERIFY_PASTE_COPY.checkLabel}
          </Btn>
          <details>
            <summary>Practice with a teaching receipt</summary>
            <Btn size="sm" variant="ghost" disabled={running} onClick={() => void loadTeachingSample()}>
              {INDEPENDENT_VERIFY_PASTE_COPY.loadSampleLabel}
            </Btn>
            <Btn size="sm" variant="ghost" disabled={running || !demoReady} onClick={() => void runDemo()}>
              {INDEPENDENT_VERIFY_PASTE_COPY.useDemoInsteadLabel}
            </Btn>
          </details>
          <Btn size="sm" variant="ghost" disabled={running} onClick={() => setStep("choose")}>Back</Btn>
        </div>
      )}

      {err && step !== "paste" && (
        <StatusBanner
          tone="error"
          title="Something went wrong"
          action={
            err.includes("Try again") ? (
              <Btn size="sm" variant="secondary" disabled={running} onClick={() => void (receiptId ? loadSavedReceipt(true) : runDemo())}>
                Try again
              </Btn>
            ) : undefined
          }
        >
          {err}
          {receiptId && <p><Link href="/verify" className="abx-brand-text-link">Check a downloaded receipt file</Link></p>}
        </StatusBanner>
      )}

      {result && (
        <div className={styles.result}>
          <VerdictHero plain={result.plain} teaching={result.teaching} />
          {!result.teaching && <p>Online checks use the evidence included in the file. To verify independently, check the file with a trust source you received separately.</p>}
          <ReceiptChecks verification={result.verification} />
          <div className={styles.limitations}>
            <SummaryBlock label="Trust boundary" value={result.plain.limitations} />
          </div>
          <SummaryBlock label="What to do next" value={result.plain.next} />

          {receiptId ? <Btn href="/verify" size="md">Check another receipt</Btn> : (
            <Btn size="md" onClick={reset}>Try another receipt</Btn>
          )}

          {result.teaching && (
            <details>
              <summary>Try another teaching outcome</summary>
              <div className={styles.examples}>
                {[
                  ["valid", "Valid example"],
                  ["wrong_audience", "Wrong audience"],
                  ["revoked", "Revoked receipt"],
                  ["stale_status", "Stale status"],
                  ["tampered_signature", "Altered signature"],
                ].map(([scenario, label]) => (
                  <Btn key={scenario} size="sm" variant="secondary" disabled={running} onClick={() => void runExample(scenario)}>
                    {label}
                  </Btn>
                ))}
              </div>
            </details>
          )}
          <VerificationFirstPartnerPathCard />

          <details aria-labelledby={advancedId}>
            <summary
              id={advancedId}
              style={{
                fontFamily: FONT,
                fontSize: "0.78rem",
                fontWeight: 700,
                color: "var(--text-secondary)",
                cursor: "pointer",
                padding: "0.25rem 0",
              }}
            >
              Advanced details
            </summary>
            <div style={{ paddingTop: "0.65rem", display: "grid", gap: "0.75rem" }}>
              {result.plain.detailRows.map((row) => (
                <SummaryBlock key={row.label} label={row.label} value={row.value} />
              ))}
              <p
                style={{
                  fontFamily: "ui-monospace, monospace",
                  fontSize: "0.7rem",
                  color: "var(--text-muted)",
                  margin: 0,
                  lineHeight: 1.5,
                  whiteSpace: "pre-line",
                }}
              >
                {result.plain.technicalIds}
              </p>
              <p style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.5 }}>
                {result.offlineNote ?? OFFLINE_INDEPENDENT_VERIFICATION_NOTE}
              </p>
              <PhaseList verification={result.verification} />
            </div>
          </details>
        </div>
      )}

      {step === "choose" && !result && (
        <p style={{ fontFamily: FONT, fontSize: "0.72rem", color: "var(--text-muted)", margin: 0, lineHeight: 1.5 }}>
          {INDEPENDENT_VERIFY_ENTRY_COPY.footerNote}{" "}
          <Link href="/verify?mode=developer" className="abx-brand-text-link">
            Developer testing tools
          </Link>
        </p>
      )}
    </div>
  );
}
