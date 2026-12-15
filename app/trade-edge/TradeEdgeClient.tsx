"use client";

import Link from "next/link";
import { AssessmentReview } from "@/components/tokenTrustCheck/AssessmentReview";
import { EvidenceVerification } from "@/components/tokenTrustCheck/EvidenceVerification";
import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";
import { canonicalEvidenceJson } from "@/lib/tokenTrustCheck/evidenceDigestInput";
import { isValidSolanaMint } from "@/lib/tokenTrustCheck/mintAddress";
import { useEffect, useState } from "react";
import { TRADE_EDGE_BASELINE_KEY as storageKey } from "@/lib/tokenTrustCheck/tradeEdgeStorage";
import styles from "./trade-edge.module.css";
import { compareTradeEdge, freshSnapshot, RULES, snapshot, type Bundle, type Packet } from "@/lib/tokenTrustCheck/tradeEdgeComparison";

const importedBaselineKey = "abraxas.trade-edge.imported-baseline";

function retainImportedBaseline(bundle?: Bundle) {
  try {
    if (bundle) sessionStorage.setItem(importedBaselineKey, JSON.stringify(bundle));
    else sessionStorage.removeItem(importedBaselineKey);
    return true;
  } catch {
    return false;
  }
}

type Result = Awaited<ReturnType<typeof compareTradeEdge>>;

const observationTime = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 6 });

function amount(value: string, decimals: number) {
  const padded = value.padStart(decimals + 1, "0");
  const whole = decimals ? padded.slice(0, -decimals) : value;
  const fraction = decimals ? padded.slice(-decimals).replace(/0+$/, "") : "";
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "");
}

export default function TradeEdgeClient({ assessmentsEnabled }: { assessmentsEnabled: boolean }) {
  const [mint, setMint] = useState("");
  const [baseline, setBaseline] = useState<Bundle>();
  const [assessment, setAssessment] = useState<TokenAssessmentResponse>();
  const latest = assessment?.portable_evidence;
  const [retry, setRetry] = useState(false);
  const [verified, setVerified] = useState<{ packet: Packet; result: Result; historical: boolean }>();
  const [working, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [importedBaseline, setImportedBaseline] = useState<Bundle>();
  const busy = working || restoring;
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function readBaseline(storage: Storage, key: string) {
      const raw = storage.getItem(key);
      if (!raw) return;
      const bundle = JSON.parse(raw) as Bundle;
      await snapshot(bundle, bundle.mint_address);
      return bundle;
    }
    async function restore() {
      const [saved, imported] = await Promise.allSettled([
        Promise.resolve().then(() => readBaseline(localStorage, storageKey)),
        Promise.resolve().then(() => readBaseline(sessionStorage, importedBaselineKey)),
      ]);
      if (!active) return;
      const savedBundle = saved.status === "fulfilled" ? saved.value : undefined;
      const importedBundle = imported.status === "fulfilled" ? imported.value : undefined;
      setBaseline(savedBundle);
      setImportedBaseline(importedBundle);
      setMint(importedBundle?.mint_address ?? savedBundle?.mint_address ?? "");
      if (imported.status === "rejected") setError("The imported baseline could not be restored. Review the baseline shown before rechecking.");
      else if (saved.status === "rejected") setError("The saved baseline could not be read or verified. You can save a new baseline.");
      setRestoring(false);
    }
    void restore();
    return () => { active = false; };
  }, []);

  const comparisonBaseline = importedBaseline ?? baseline;

  async function assess() {
    if (!assessmentsEnabled || busy) return;
    const requestedMint = mint.trim();
    if (!isValidSolanaMint(requestedMint)) {
      setError("Enter a valid Solana token mint address.");
      return;
    }
    setBusy(true); setError(""); setNotice(""); setAssessment(undefined); setRetry(false);
    if (!verified?.historical) setVerified(undefined);
    try {
      const response = await fetch("/api/token-trust-check/assess", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint: requestedMint }),
      });
      if (!response.ok) {
        setRetry(true);
        setError(response.status === 429 ? "The assessment limit was reached. Try again shortly."
          : response.status === 503 ? "Live assessment is temporarily unavailable. Try again shortly."
          : "The assessment could not be retrieved. Check the mint and try again.");
        return;
      }
      const data = await response.json() as TokenAssessmentResponse;
      const bundle = data.portable_evidence as Bundle;
      if (data.success !== true || typeof data.evidence?.digest !== "string") throw Error();
      await freshSnapshot(bundle, requestedMint, data.evidence.digest);
      const entry = bundle.evidence_manifest[0];
      if (data.mint !== requestedMint || entry.coingecko_contract_address !== requestedMint ||
          canonicalEvidenceJson(entry.assessment) !== canonicalEvidenceJson(data.assessment)) {
        throw Error("Assessment and evidence do not match");
      }
      if (comparisonBaseline?.mint_address === requestedMint) {
        const packet = { baseline: comparisonBaseline, current: bundle, rule_version: RULES, evaluated_at: new Date().toISOString() };
        try { setVerified({ packet, result: await compareTradeEdge(packet), historical: false }); }
        catch { setError("The saved and latest observations could not be compared. Check again for newer evidence."); }
      }
      setAssessment(data);
    } catch {
      setRetry(true);
      setError("Could not verify a fresh observation for this token. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  function saveBaseline(bundle: Bundle) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(bundle));
      setBaseline(bundle);
      setImportedBaseline(undefined);
      setNotice("Baseline saved in this browser.");
      setError(retainImportedBaseline() ? "" : "The imported selection could not be cleared from this tab’s storage.");
    } catch { setError("Browser storage is unavailable."); }
  }

  async function openSignal(read: () => Promise<Packet>, recordedExample = false) {
    setBusy(true); setError(""); setNotice(""); setVerified(undefined); setAssessment(undefined); setRetry(false);
    try {
      const packet = await read();
      const result = await compareTradeEdge(packet);
      setVerified({ packet, result, historical: true });
      setImportedBaseline(packet.current);
      const retained = retainImportedBaseline(packet.current);
      if (!retained) setNotice("The imported baseline is available until you reload this tab.");
      setMint(result.mint);
      if (recordedExample && !retained) {
        setNotice("The recorded example is verified. This tab cannot retain its baseline after reload.");
      } else if (recordedExample) {
        setNotice("Recorded USDC example verified.");
      }
    } catch {
      setError(recordedExample ? "The recorded example could not be verified. Try opening it again." : "This signal is invalid, incompatible, or could not be verified.");
    }
    finally { setBusy(false); }
  }

  function downloadEvidence(evidence: Packet | Bundle, filename: string) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(evidence)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const change = verified?.result.changes.find(item => item.rule === "supply");
  const holderChange = verified?.result.changes.find(item => item.rule === "top-ten-share-1pp");
  const currentEntry = verified?.packet.current.evidence_manifest[0];
  const previousEntry = verified?.packet.baseline.evidence_manifest[0];
  const rawSymbol = currentEntry?.token_symbol;
  const symbol = typeof rawSymbol === "string" && /^[A-Za-z0-9]{1,12}$/.test(rawSymbol) && rawSymbol === previousEntry?.token_symbol
    ? rawSymbol : "Token";
  const supplyValues = change && typeof change.before === "string" && typeof change.now === "string" && verified
    ? { delta: amount((BigInt(change.now) < BigInt(change.before)
          ? BigInt(change.before) - BigInt(change.now) : BigInt(change.now) - BigInt(change.before)).toString(), verified.result.decimals),
        dropped: BigInt(change.now) < BigInt(change.before) } : undefined;

  const activeBaseline = comparisonBaseline?.mint_address === mint.trim() ? comparisonBaseline : undefined;
  const activeEntry = activeBaseline?.evidence_manifest[0];
  const activeTime = activeEntry?.onchain.observed_at;
  const candidate = latest ?? (verified?.historical ? verified.packet.current : undefined);
  const canSave = candidate && candidate.evidence_commitment.digest !== baseline?.evidence_commitment.digest;
  const activeIsSaved = Boolean(activeBaseline && !importedBaseline);
  const signalImport = <details className={styles.advanced}>
    <summary>Import evidence</summary>
    <div className={styles.signalImport}>
      <label className={styles.importLabel}>{verified ? "Verify another signal file" : "Verify a signal file"}
        <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
          const file = event.target.files?.[0];
          if (file) void openSignal(async () => {
            if (file.size > 256_000) throw Error();
            return JSON.parse(await file.text()) as Packet;
          });
          event.target.value = "";
        }} />
      </label>
      <p className={styles.muted}>Signal files are verified in this browser.</p>
    </div>
  </details>;
  const controls = <section className={styles.comparisonControls} aria-label="Comparison controls">
    {activeBaseline && activeEntry && <div className={styles.reference} role="group" aria-label="Active baseline">
      <div>
        <h2>Active baseline</h2>
        <p>{activeIsSaved ? "Saved in this browser" : "Later observation from the imported signal"}</p>
      </div>
      <dl>
        <div><dt>Finalized supply</dt><dd>{amount(activeEntry.onchain.supply_base_units, activeEntry.onchain.decimals)}</dd></div>
        {activeTime && Number.isFinite(Date.parse(activeTime)) && <div>
          <dt>Observed</dt><dd><time dateTime={activeTime}>{observationTime.format(new Date(activeTime))} UTC</time></dd>
        </div>}
        <div className={styles.mint}><dt>Solana mint</dt><dd><code>{activeBaseline.mint_address}</code></dd></div>
      </dl>
    </div>}
    <form aria-describedby={assessmentsEnabled ? undefined : "token-check-availability"} className={styles.recheck} onSubmit={event => { event.preventDefault(); void assess(); }}>
      <label className={styles.mintField}>Solana token mint
        <input value={mint} required maxLength={44} disabled={busy} autoComplete="off" spellCheck={false}
          placeholder="Paste a Solana mint address"
          onChange={event => {
            setMint(event.target.value);
            setImportedBaseline(undefined);
            setAssessment(undefined);
            setVerified(undefined);
            setNotice("");
            setRetry(false);
            setError(retainImportedBaseline() ? "" : "The imported selection could not be cleared from this tab’s storage.");
          }} />
      </label>
      <button className={styles.button} disabled={busy || !assessmentsEnabled || mint.trim() === ""}>{busy && working ? "Checking…" : retry ? "Retry last mint" : activeBaseline && assessmentsEnabled ? "What changed?" : "Check Token"}</button>
    </form>
    {!assessmentsEnabled && <p id="token-check-availability" className={styles.muted}>Live provider checks are unavailable in this environment. Explore recorded evidence below.</p>}
    {!latest && !verified && <div className={styles.example}>
      <div>
        <strong>USDC <span>· Solana</span></strong>
        <p>Compare two recorded checks from Seeker.</p>
      </div>
      <button type="button" className={assessmentsEnabled ? styles.secondary : styles.button} disabled={busy}
        onClick={() => void openSignal(async () => (await import("./recorded-seeker-usdc.json")).default as unknown as Packet, true)}>
        Explore recorded USDC example
      </button>
    </div>}
    {canSave && <button className={styles.secondary} type="button" disabled={busy} onClick={() => saveBaseline(candidate)}>
      {latest ? (baseline ? "Replace baseline" : "Save baseline") :
        (baseline ? "Replace baseline with later observation" : "Save later observation as baseline")}
    </button>}
    {baseline && <details className={styles.manage}>
      <summary>Manage saved baseline</summary>
      {baseline && !activeIsSaved && <dl className={styles.savedSummary}>
        <div><dt>Saved mint</dt><dd><code>{baseline.mint_address}</code></dd></div>
        <div><dt>Saved supply</dt><dd>{amount(baseline.evidence_manifest[0].onchain.supply_base_units, baseline.evidence_manifest[0].onchain.decimals)}</dd></div>
      </dl>}
      <div className={styles.controls}>
        {baseline && <button className={styles.secondary} type="button" disabled={busy} onClick={() => {
          try {
            localStorage.removeItem(storageKey);
            setBaseline(undefined);
            setNotice("Baseline removed.");
            setError("");
          } catch { setError("The baseline could not be removed."); }
        }}>Forget baseline</button>}
      </div>
    </details>}
  </section>;

  const assessmentPanel = assessment && latest && <article className={styles.result} aria-label="Token assessment">
      <div className={styles.resultMain}>
        <div className={styles.meta}><span>Solana</span><span>Latest observation</span></div>
        <h2>{latest.evidence_manifest[0].token_name || "Token assessment"}</h2>
        <p className={styles.resultStatus} role="status">Commitment matches <span aria-hidden="true">·</span> Unsigned assessment</p>
        <p><code>{latest.mint_address}</code></p>
        {!verified && <AssessmentReview assessment={assessment} mint={latest.mint_address} />}
      </div>
      {verified && <details className={styles.proof}>
        <summary>Review latest assessment</summary>
        <AssessmentReview assessment={assessment} mint={latest.mint_address} />
      </details>}
      <details className={styles.proof}>
        <summary>Verify latest assessment evidence</summary>
        <EvidenceVerification assessment={assessment} mint={latest.mint_address} />
      </details>
    </article>;

  return <section className={styles.surface} aria-busy={busy}>
    <header className={styles.intro}>
      <h1>Abraxas Token Check</h1>
      <p>Check a token. Understand the evidence. See what changed.</p>
    </header>

    {error && <p role="alert" className={styles.error}>{error}</p>}
    {busy && <p role="status" className={styles.status}>{restoring ? "Restoring your baseline…" : "Checking evidence…"}</p>}
    {notice && <p role="status" className={styles.status}>{notice}</p>}

    {!verified && assessmentPanel}
    <div role={verified ? "article" : undefined} className={verified ? styles.result : undefined} aria-label={verified ? "Comparison result" : undefined}>
      {verified && <div className={styles.resultMain}>
        <div className={styles.meta}><span>{symbol} / Solana</span><span>{verified.historical ? "Historical comparison" : "Latest comparison"}</span></div>
        <h2>{supplyValues ? symbol + (supplyValues.dropped ? " supply dropped." : " supply rose.")
          : holderChange ? "Largest token accounts’ share changed." : verified.result.outcome}</h2>
        {supplyValues && <p className={styles.magnitude}>{supplyValues.dropped ? "−" : "+"}{supplyValues.delta}<span className={styles.unit}>{symbol === "Token" ? "tokens" : symbol}</span></p>}
        {verified.historical && <p className={styles.muted}>These recorded observations do not establish current conditions.</p>}
        {supplyValues && <p className={styles.muted}>The change was observed between finalized Solana checks. The cause is unknown.</p>}
        <p className={styles.resultStatus}>Both commitments match <span aria-hidden="true">·</span> Unsigned assessment</p>
        <dl className={styles.observations}>
          {verified.result.observations.map((time, index) => <div key={time}>
            <dt>{index ? "Later observation" : "Earlier observation"}</dt>
            <dd className={styles.number}>{amount((index ? verified.packet.current : verified.packet.baseline).evidence_manifest[0].onchain.supply_base_units, verified.result.decimals)}</dd>
            <dd><time dateTime={time}>{observationTime.format(new Date(time))} UTC</time></dd>
          </div>)}
        </dl>
        {holderChange && typeof holderChange.before === "number" && typeof holderChange.now === "number" && <p className={styles.muted}>
          The ten largest token accounts held {percent.format(holderChange.before)} before and {percent.format(holderChange.now)} at the later check.
        </p>}
      </div>}
      {controls}
      {verified && <dl className={styles.coverage}>
        <div><dt>Largest-account share</dt><dd>{verified.result.holderCoverage ? "Comparable across both checks" : "Coverage unavailable"}</dd></div>
        <div><dt>Holder activity</dt><dd>Couldn’t be verified</dd></div>
      </dl>}
      {verified && <details className={styles.proof}>
        <summary>Verify evidence</summary>
        <p>Both V2 commitments were recomputed from the supplied observations. Integrity checks do not establish issuer authorization or market safety.</p>
        <dl>
          <dt>Supply source</dt><dd>Solana RPC · finalized</dd>
          <dt>Solana mint</dt><dd><code>{verified.result.mint}</code></dd>
          <dt>Comparison rule</dt><dd><code>{verified.result.ruleVersion}</code></dd>
          <dt>Earlier commitment</dt><dd><code>{verified.packet.baseline.evidence_commitment.digest}</code></dd>
          <dt>Later commitment</dt><dd><code>{verified.packet.current.evidence_commitment.digest}</code></dd>
        </dl>
        {verified.result.changes.filter(item => item.rule !== "supply").map(item => <p key={item.rule}>{item.rule} · {String(item.before)} → {String(item.now)}</p>)}
        <button className={styles.secondary} type="button" onClick={() => downloadEvidence(verified.packet, "abraxas-token-comparison.json")}>Export signal</button>
      </details>}
    </div>
    {verified && assessmentPanel}
    {signalImport}
    <p className={styles.receipts}>Have an issuer’s decision receipt? <Link href="/verify">Verify it independently</Link>.</p>
  </section>;
}
