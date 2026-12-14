"use client";

import { useEffect, useState } from "react";
import styles from "./trade-edge.module.css";
import { compareTradeEdge, RULES, snapshot, type Bundle, type Packet } from "@/lib/tokenTrustCheck/tradeEdgeComparison";

const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const storageKey = "abraxas.trade-edge.baseline";
type Result = Awaited<ReturnType<typeof compareTradeEdge>>;

function amount(value: string, decimals: number) {
  if (decimals === 0) return value;
  const padded = value.padStart(decimals + 1, "0");
  return (padded.slice(0, -decimals) + "." + padded.slice(-decimals)).replace(/\.?0+$/, "");
}

export default function TradeEdgeClient({ assessmentsEnabled }: { assessmentsEnabled: boolean }) {
  const [mint, setMint] = useState(usdc);
  const [baseline, setBaseline] = useState<Bundle>();
  const [latest, setLatest] = useState<Bundle>();
  const [verified, setVerified] = useState<{ packet: Packet; result: Result; historical: boolean }>();
  const [busy, setBusy] = useState(false);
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
    void restore().catch(() => { if (active) setError("The saved baseline could not be read or verified."); });
    return () => { active = false; };
  }, []);

  const comparisonBaseline = verified?.historical ? verified.packet.current : baseline;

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
      await snapshot(bundle, requestedMint, data.evidence.digest);
      if (comparisonBaseline?.mint_address === requestedMint) {
        const packet = { baseline: comparisonBaseline, current: bundle, rule_version: RULES, evaluated_at: new Date().toISOString() };
        try { setVerified({ packet, result: await compareTradeEdge(packet), historical: false }); }
        catch { setError("The saved and latest observations could not be compared. Check again for newer evidence."); }
      }
      setLatest(bundle);
    } catch {
      setError("Could not verify a fresh check. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  function saveBaseline() {
    if (!latest) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(latest));
      setBaseline(latest); setNotice("Baseline saved in this browser."); setError("");
    } catch { setError("Browser storage is unavailable."); }
  }

  async function importSignal(file: File) {
    setBusy(true); setError(""); setNotice(""); setVerified(undefined); setLatest(undefined);
    try {
      if (file.size > 256_000) throw Error();
      const packet = JSON.parse(await file.text()) as Packet;
      const result = await compareTradeEdge(packet);
      setVerified({ packet, result, historical: true }); setMint(result.mint);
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

  const change = verified?.result.changes.find(item => item.rule === "supply");
  const holderChange = verified?.result.changes.find(item => item.rule === "top-ten-share-1pp");
  const currentEntry = verified?.packet.current.evidence_manifest[0];
  const previousEntry = verified?.packet.baseline.evidence_manifest[0];
  const rawSymbol = currentEntry?.token_symbol;
  const symbol = typeof rawSymbol === "string" && /^[A-Za-z0-9]{1,12}$/.test(rawSymbol) && rawSymbol === previousEntry?.token_symbol
    ? rawSymbol : "Token";
  const supplyValues = change && typeof change.before === "string" && typeof change.now === "string" && verified
    ? { before: amount(change.before, verified.result.decimals), now: amount(change.now, verified.result.decimals),
        dropped: BigInt(change.now) < BigInt(change.before) } : undefined;

  return <section className={styles.surface}>
    <h1 className="text-3xl font-semibold">Trade Edge</h1>
    <p>See what changed between finalized Solana checks.</p>
    {assessmentsEnabled ? <form className="space-y-3" onSubmit={event => { event.preventDefault(); void assess(); }}>
      <label className="block">Solana mint
        <input className="mt-1 block w-full rounded-lg border border-white/20 bg-black/20 px-3 py-2" value={mint}
          required minLength={32} maxLength={44} disabled={busy}
          onChange={event => { setMint(event.target.value); setLatest(undefined); setVerified(undefined); setError(""); setNotice(""); }} />
      </label>
      <button className={styles.button} disabled={busy}>{comparisonBaseline?.mint_address === mint.trim() ? "What changed?" : "Check token"}</button>
      {baseline && <button className={styles.secondary} type="button" disabled={busy} onClick={() => {
        try { localStorage.removeItem(storageKey); setBaseline(undefined); setNotice("Baseline removed."); setError(""); }
        catch { setError("The baseline could not be removed."); }
      }}>Forget baseline</button>}
    </form> : <p>Live assessments are unavailable in this environment. You can still verify a saved signal.</p>}
    <label className="block text-sm">Verify a signal file
      <input className="mt-1 block max-w-full" type="file" accept=".json,application/json" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        if (file) void importSignal(file);
        event.target.value = "";
      }} />
    </label>
    {busy && <p role="status">Checking evidence…</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {latest && <div className="space-y-2">
      <p>Assessment Unsigned</p>
      <button className={styles.secondary} onClick={saveBaseline}>{baseline?.mint_address === latest.mint_address ? "Replace baseline" : "Save baseline"}</button>
    </div>}
    {verified && <article className={styles.card}>
      <h2 className="text-2xl font-semibold">{supplyValues ? symbol + (supplyValues.dropped ? " supply dropped." : " supply rose.")
        : holderChange ? "Largest token accounts’ share changed." : verified.result.outcome}</h2>
      {verified.historical && <p>Historical comparison. The signal does not establish current conditions.</p>}
      {supplyValues && <p>Supply went from {supplyValues.before} to {supplyValues.now} between finalized Solana checks. The reason is unknown.</p>}
      <p className="break-words">{verified.result.observations.join(" → ")}</p>
      {holderChange && typeof holderChange.before === "number" && typeof holderChange.now === "number" && <p>
        The ten largest token accounts held {Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 6 }).format(holderChange.before)} before
        {" and "}{Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 6 }).format(holderChange.now)} at the latest check.
      </p>}
      <p>{verified.result.holderCoverage ? "Comparable coverage for the ten largest token accounts."
        : "Largest-account share couldn’t be compared across both checks."} Large-wallet activity couldn’t be verified.</p>
      <details className="space-y-2">
        <summary className="cursor-pointer text-violet-200">Verify evidence</summary>
        <p>Both evidence digests matched. Assessment Unsigned. This checks integrity against the supplied commitments.</p>
        <p>{verified.result.ruleVersion}</p>
        {verified.result.changes.map(item => <p className="break-all" key={item.rule}>{item.rule} · {String(item.before)} → {String(item.now)}</p>)}
        <button className={styles.secondary} onClick={exportSignal}>Export signal</button>
      </details>
    </article>}
  </section>;
}
