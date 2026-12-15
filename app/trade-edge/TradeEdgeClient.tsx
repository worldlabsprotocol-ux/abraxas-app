"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TRADE_EDGE_BASELINE_KEY as storageKey } from "@/lib/tokenTrustCheck/tradeEdgeStorage";
import styles from "./trade-edge.module.css";
import { compareTradeEdge, freshSnapshot, RULES, snapshot, type Bundle, type Packet } from "@/lib/tokenTrustCheck/tradeEdgeComparison";

const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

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
  const [mint, setMint] = useState(usdc);
  const [baseline, setBaseline] = useState<Bundle>();
  const [latest, setLatest] = useState<Bundle>();
  const [verified, setVerified] = useState<{ packet: Packet; result: Result; historical: boolean }>();
  const [working, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [importedBaseline, setImportedBaseline] = useState<Bundle>();
  const busy = working || restoring;
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function restore() {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as Bundle;
      await snapshot(saved, saved.mint_address);
      if (active) { setBaseline(saved); setMint(saved.mint_address); }
    }
    void restore()
      .catch(() => { if (active) setError("The saved baseline could not be read or verified. You can save a new baseline."); })
      .finally(() => { if (active) setRestoring(false); });
    return () => { active = false; };
  }, []);

  const comparisonBaseline = importedBaseline ?? baseline;

  async function assess() {
    setBusy(true); setError(""); setNotice(""); setLatest(undefined);
    if (!verified?.historical) setVerified(undefined);
    try {
      const requestedMint = mint.trim();
      const response = await fetch("/api/token-trust-check/assess", {
        method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint: requestedMint }),
      });
      if (!response.ok) {
        setError(response.status === 429 ? "The assessment limit was reached. Try again shortly."
          : "The assessment could not be retrieved. Check the mint and try again.");
        return;
      }
      const data = await response.json();
      const bundle = data.portable_evidence as Bundle;
      if (data.success !== true || typeof data.evidence?.digest !== "string") throw Error();
      await freshSnapshot(bundle, requestedMint, data.evidence.digest);
      if (comparisonBaseline?.mint_address === requestedMint) {
        const packet = { baseline: comparisonBaseline, current: bundle, rule_version: RULES, evaluated_at: new Date().toISOString() };
        try { setVerified({ packet, result: await compareTradeEdge(packet), historical: false }); }
        catch { setError("The saved and latest observations could not be compared. Check again for newer evidence."); }
      }
      setLatest(bundle);
    } catch {
      setError("Could not verify a fresh observation for this token. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  function saveBaseline(bundle: Bundle) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(bundle));
      setBaseline(bundle); setImportedBaseline(undefined); setNotice("Baseline saved in this browser."); setError("");
    } catch { setError("Browser storage is unavailable."); }
  }

  async function importSignal(file: File) {
    setBusy(true); setError(""); setNotice(""); setVerified(undefined); setLatest(undefined);
    setImportedBaseline(undefined);
    try {
      if (file.size > 256_000) throw Error();
      const packet = JSON.parse(await file.text()) as Packet;
      const result = await compareTradeEdge(packet);
      setVerified({ packet, result, historical: true });
      setImportedBaseline(packet.current);
      setMint(result.mint);
    } catch { setError("This signal is invalid, incompatible, or could not be verified."); }
    finally { setBusy(false); }
  }

  function exportSignal() {
    if (!verified) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(verified.packet)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = "abraxas-trade-edge-signal.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const savedEntry = baseline?.evidence_manifest[0];
  const savedTime = savedEntry?.onchain.observed_at;
  const change = verified?.result.changes.find(item => item.rule === "supply");
  const holderChange = verified?.result.changes.find(item => item.rule === "top-ten-share-1pp");
  const currentEntry = verified?.packet.current.evidence_manifest[0];
  const previousEntry = verified?.packet.baseline.evidence_manifest[0];
  const rawSymbol = currentEntry?.token_symbol;
  const symbol = typeof rawSymbol === "string" && /^[A-Za-z0-9]{1,12}$/.test(rawSymbol) && rawSymbol === previousEntry?.token_symbol
    ? rawSymbol : "Token";
  const supplyValues = change && typeof change.before === "string" && typeof change.now === "string" && verified
    ? { before: amount(change.before, verified.result.decimals), now: amount(change.now, verified.result.decimals),
        delta: amount((BigInt(change.now) < BigInt(change.before)
          ? BigInt(change.before) - BigInt(change.now) : BigInt(change.now) - BigInt(change.before)).toString(), verified.result.decimals),
        dropped: BigInt(change.now) < BigInt(change.before) } : undefined;

  return <section className={styles.surface} aria-busy={busy}>
    <header className={styles.intro}>
      <h1>Trade Edge</h1>
      <p>See what changed between finalized Solana observations and verify the evidence.</p>
    </header>

    {error && <p role="alert" className={styles.error}>{error}</p>}
    {busy && <p role="status" className={styles.status}>{restoring ? "Restoring your baseline…" : "Checking evidence…"}</p>}
    {notice && <p role="status" className={styles.status}>{notice}</p>}

    {verified && <article className={styles.result} aria-label="Comparison result">
      <div className={styles.resultMain}>
        <div className={styles.meta}><span>{symbol} / Solana</span><span>{verified.historical ? "Historical comparison" : "Latest comparison"}</span></div>
        <h2>{supplyValues ? symbol + (supplyValues.dropped ? " supply dropped." : " supply rose.")
          : holderChange ? "Largest token accounts’ share changed." : verified.result.outcome}</h2>
        {supplyValues && <p className={styles.magnitude}>{supplyValues.dropped ? "−" : "+"}{supplyValues.delta}<span className={styles.unit}>{symbol === "Token" ? "tokens" : symbol}</span></p>}
        {verified.historical && <p className={styles.muted}>These recorded observations do not establish current conditions.</p>}
        {supplyValues && <p className={styles.muted}>The change was observed between finalized Solana checks. The cause is unknown.</p>}
        <dl className={styles.observations}>
          {verified.result.observations.map((time, index) => <div key={time}>
            <dt>{index ? "Later observation" : "Earlier observation"}</dt>
            {supplyValues && <dd className={styles.number}>{index ? supplyValues.now : supplyValues.before}</dd>}
            <dd><time dateTime={time}>{observationTime.format(new Date(time))} UTC</time></dd>
          </div>)}
        </dl>
        {holderChange && typeof holderChange.before === "number" && typeof holderChange.now === "number" && <p className={styles.muted}>
          The ten largest token accounts held {percent.format(holderChange.before)} before and {percent.format(holderChange.now)} at the later check.
        </p>}
      </div>
      <dl className={styles.coverage}>
        <div><dt>Evidence integrity</dt><dd>Both commitments match</dd></div>
        <div><dt>Assessment</dt><dd>Unsigned</dd></div>
        <div><dt>Largest-account share</dt><dd>{verified.result.holderCoverage ? "Comparable across both checks" : "Coverage unavailable"}</dd></div>
        <div><dt>Holder activity</dt><dd>Couldn’t be verified</dd></div>
      </dl>
      <details className={styles.proof}>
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
        <button className={styles.secondary} type="button" onClick={exportSignal}>Export signal</button>
      </details>
    </article>}

    <div className={styles.actions}>
      {baseline && savedEntry && <section className={styles.baseline} aria-label="Saved baseline">
        <div>
          <h2>Saved baseline</h2>
          <p>Finalized Solana observation · Stored in this browser</p>
          {savedTime && Number.isFinite(Date.parse(savedTime)) &&
            <time dateTime={savedTime}>{observationTime.format(new Date(savedTime))} UTC</time>}
          <dl>
            <div><dt>Supply</dt><dd>{amount(savedEntry.onchain.supply_base_units, savedEntry.onchain.decimals)}</dd></div>
            <div><dt>Mint</dt><dd><code>{baseline.mint_address}</code></dd></div>
          </dl>
        </div>
        <button className={styles.secondary} type="button" disabled={busy} onClick={() => {
          try { localStorage.removeItem(storageKey); setBaseline(undefined); setImportedBaseline(undefined); setNotice("Baseline removed."); setError(""); }
          catch { setError("The baseline could not be removed."); }
        }}>Forget baseline</button>
      </section>}
      {verified?.historical && <div className={styles.controls}>
        <button className={styles.secondary} type="button" disabled={busy} onClick={() => saveBaseline(verified.packet.current)}>
          {baseline ? "Replace baseline with later observation" : "Save later observation as baseline"}
        </button>
      </div>}
      {assessmentsEnabled && importedBaseline && !verified?.historical && <p className={styles.muted}>Rechecks use the later observation from the imported signal.</p>}
      {assessmentsEnabled && <form onSubmit={event => { event.preventDefault(); void assess(); }}>
        <label>Solana mint
          <input value={mint} required minLength={32} maxLength={44} disabled={busy}
            onChange={event => { setMint(event.target.value); setImportedBaseline(undefined); setLatest(undefined); setVerified(undefined); setError(""); setNotice(""); }} />
        </label>
        <div className={styles.controls}>
          <button className={styles.button} disabled={busy}>{comparisonBaseline?.mint_address === mint.trim() ? "What changed?" : "Check token"}</button>
        </div>
      </form>}
      {latest && <div className={styles.controls}>
        <p>Assessment Unsigned</p>
        <button className={styles.secondary} type="button" onClick={() => saveBaseline(latest)}>{baseline?.mint_address === latest.mint_address ? "Replace baseline" : "Save baseline"}</button>
      </div>}
      <label className={styles.importLabel}>{verified ? "Verify another signal file" : "Verify a signal file"}
        <input type="file" accept=".json,application/json" disabled={busy} onChange={event => {
          const file = event.target.files?.[0];
          if (file) void importSignal(file);
          event.target.value = "";
        }} />
      </label>
      <p className={styles.muted}>{assessmentsEnabled ? "Imported signals are verified in this browser." : "Live assessments are unavailable in this environment. Saved signals can be verified in this browser."}</p>
    </div>
    <p className={styles.receipts}>Have an issuer’s decision receipt? <Link href="/verify">Verify it independently</Link>.</p>
  </section>;
}
