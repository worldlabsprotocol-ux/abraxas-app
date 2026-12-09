/**
 * Seeker track journey — wallet-first.
 * Reuses POST /api/token-trust-check/assess. Requires a real wallet signature
 * over the evidence digest. Does not claim issuer-authorized receipts.
 */

"use client";

import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useWallet } from "@solana/wallet-adapter-react";
import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";

const WalletMultiButtonDynamic = dynamic(
  async () => (await import("@solana/wallet-adapter-react-ui")).WalletMultiButton,
  { ssr: false },
);

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

type Stage = "connect" | "assess" | "sign" | "done";

export default function SeekerTokenTrustClient() {
  const { publicKey, signMessage, connected } = useWallet();
  const [stage, setStage] = useState<Stage>("connect");
  const [mint, setMint] = useState("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  const [assessment, setAssessment] = useState<TokenAssessmentResponse | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const messageBytes = useMemo(() => {
    if (!assessment || !publicKey) return null;
    const text =
      `abraxas:seeker-token-trust:v1\n` +
      `wallet=${publicKey.toBase58()}\n` +
      `mint=${assessment.mint}\n` +
      `digest=${assessment.evidence.digest}\n` +
      `receipt=unsigned\n`;
    return new TextEncoder().encode(text);
  }, [assessment, publicKey]);

  const runAssessment = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/token-trust-check/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint: mint.trim() }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
      setAssessment(body as TokenAssessmentResponse);
      setStage("sign");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assessment failed");
    } finally {
      setBusy(false);
    }
  }, [mint]);

  const signDigest = useCallback(async () => {
    if (!signMessage || !messageBytes || !assessment) {
      setError("Wallet must support message signing.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const sig = await signMessage(messageBytes);
      setSignature(toHex(sig));
      setStage("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Signature rejected");
    } finally {
      setBusy(false);
    }
  }, [signMessage, messageBytes, assessment]);

  return (
    <div className="mx-auto min-h-screen max-w-lg bg-black px-4 py-8 text-gray-100">
      <p className="text-xs uppercase tracking-[0.2em] text-violet-300">Seeker Mobile · Superteam</p>
      <h1 className="mt-2 text-2xl font-semibold">Wallet-signed Token Trust</h1>
      <p className="mt-2 text-sm text-gray-400">
        Distinct from the consumer web journey. Same assessment API. Your wallet signs an acknowledgment of the
        unsigned evidence digest — this is <strong>not</strong> an issuer receipt.
      </p>

      <div className="mt-6">
        <WalletMultiButtonDynamic />
      </div>

      {error && (
        <div className="mt-4 rounded border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>
      )}

      {connected && stage === "connect" && (
        <button
          type="button"
          className="mt-6 w-full rounded-lg bg-violet-600 py-3 text-sm font-semibold"
          onClick={() => setStage("assess")}
        >
          Continue to assessment
        </button>
      )}

      {(stage === "assess" || stage === "sign" || stage === "done") && (
        <div className="mt-6 space-y-3">
          <label className="block text-xs text-gray-400">Solana mint</label>
          <input
            className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 font-mono text-sm"
            value={mint}
            onChange={(e) => setMint(e.target.value)}
            disabled={busy || stage !== "assess"}
          />
          {stage === "assess" && (
            <button
              type="button"
              disabled={busy}
              className="w-full rounded-lg bg-violet-600 py-3 text-sm font-semibold disabled:opacity-50"
              onClick={() => void runAssessment()}
            >
              {busy ? "Assessing…" : "Run Token Trust Check"}
            </button>
          )}
        </div>
      )}

      {assessment && (
        <div className="mt-6 space-y-2 rounded-lg border border-gray-800 bg-gray-950 p-4 text-sm">
          <p className="font-semibold text-violet-200">{assessment.assessment.label}</p>
          <p className="text-gray-400">{assessment.assessment.summary}</p>
          <p className="break-all font-mono text-xs text-gray-500">digest {assessment.evidence.digest}</p>
          <p className="text-xs text-amber-300">
            Receipt: {assessment.verification_options.receipt_issuance_status} (Assessment Unsigned)
          </p>
        </div>
      )}

      {stage === "sign" && (
        <button
          type="button"
          disabled={busy || !signMessage}
          className="mt-4 w-full rounded-lg bg-emerald-600 py-3 text-sm font-semibold disabled:opacity-50"
          onClick={() => void signDigest()}
        >
          {busy ? "Awaiting wallet…" : "Sign digest acknowledgment"}
        </button>
      )}

      {stage === "done" && signature && publicKey && (
        <div className="mt-6 space-y-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
          <p className="font-semibold text-emerald-200">Wallet acknowledgment recorded locally</p>
          <p className="break-all font-mono text-xs text-gray-400">wallet {publicKey.toBase58()}</p>
          <p className="break-all font-mono text-xs text-gray-400">sig {signature}</p>
          <p className="text-xs text-gray-500">
            This proves the connected Seeker/wallet user signed the digest message. It does not replace Abraxas
            issuer Authority or Continuity receipts.
          </p>
        </div>
      )}
    </div>
  );
}
