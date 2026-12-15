/**
 * Token Trust Check Application
 *
 * Premium dark, mobile-first consumer experience.
 * Three stages: Select Token → Review Assessment → Verify Evidence
 */

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { freshSnapshot } from "@/lib/tokenTrustCheck/tradeEdgeComparison";
import { TRADE_EDGE_BASELINE_KEY } from "@/lib/tokenTrustCheck/tradeEdgeStorage";
import { TokenSelection } from "@/components/tokenTrustCheck/TokenSelection";
import { AssessmentReview } from "@/components/tokenTrustCheck/AssessmentReview";
import { EvidenceVerification } from "@/components/tokenTrustCheck/EvidenceVerification";
import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";
import styles from "./journey.module.css";

type AppStage = "select" | "review" | "verify";

export default function TokenTrustCheckClient() {
  const router = useRouter();
  const [savingBaseline, setSavingBaseline] = useState(false);
  const [baselineError, setBaselineError] = useState("");
  const [stage, setStage] = useState<AppStage>("select");
  const [assessment, setAssessment] = useState<TokenAssessmentResponse | null>(null);
  const [selectedMint, setSelectedMint] = useState<string>("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTokenSelected = async (mint: string) => {
    setSelectedMint(mint);
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch("/api/token-trust-check/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          errorData.error || `HTTP ${response.status}: Failed to assess token`,
        );
      }

      const data = (await response.json()) as TokenAssessmentResponse;
      setAssessment(data);
      setStage("review");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleProceedToVerify = () => {
    if (assessment) {
      setStage("verify");
    }
  };

  async function openTradeEdge() {
    if (!assessment || savingBaseline) return;
    setSavingBaseline(true);
    setBaselineError("");
    try {
      const bundle = assessment.portable_evidence;
      await freshSnapshot(bundle, selectedMint, assessment.evidence.digest);
      localStorage.setItem(TRADE_EDGE_BASELINE_KEY, JSON.stringify(bundle));
      router.push("/trade-edge");
    } catch {
      setBaselineError("Could not verify fresh evidence or save the baseline. Run a new assessment or check browser storage.");
      setSavingBaseline(false);
    }
  }

  const handleReset = () => {
    setBaselineError("");
    setStage("select");
    setAssessment(null);
    setSelectedMint("");
    setError(null);
  };

  return (
    <div className={styles.journey}>
      {/* Header */}
      <header className="border-b border-gray-800 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-2xl font-bold text-gray-50">Abraxas Token Trust</h1>
          <p className="mt-1 text-sm text-gray-400">
            Independent evidence-based token assessment
          </p>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6 lg:px-8">
        {error && !isLoading && (
          <div className="mb-6 rounded-lg border border-red-500/20 bg-red-500/5 p-4">
            <p className="text-sm text-red-200">{error}</p>
            <button
              onClick={() => void handleTokenSelected(selectedMint)}
              className="mt-3 inline-block text-sm text-red-400 hover:text-red-300"
            >
              Retry last mint
            </button>
          </div>
        )}

        {isLoading && (
          <div className="flex flex-col items-center justify-center py-12">
            <div className="mb-4 h-8 w-8 animate-spin rounded-full border-2 border-gray-700 border-t-blue-500"></div>
            <p className="text-gray-400">Fetching token data...</p>
          </div>
        )}

        {!isLoading && stage === "select" && (
          <TokenSelection
            onTokenSelected={handleTokenSelected}
            isLoading={isLoading}
          />
        )}

        {!isLoading && stage === "review" && assessment && (
          <AssessmentReview
            assessment={assessment}
            mint={selectedMint}
            onProceedToVerify={handleProceedToVerify}
            onBack={handleReset}
          />
        )}

        {!isLoading && stage === "verify" && assessment && (
          <>
            <EvidenceVerification
              assessment={assessment}
              mint={selectedMint}
              onBack={() => setStage("review")}
              onReset={handleReset}
            />
            <section aria-label="Trade Edge baseline">
              <h2>Track changes in Trade Edge</h2>
              <p>Use this assessment as your baseline. It replaces any baseline saved in this browser.</p>
              <button type="button" disabled={savingBaseline} onClick={() => void openTradeEdge()}>
                {savingBaseline ? "Verifying baseline…" : "Save baseline and open Trade Edge"}
              </button>
              {baselineError && <p role="alert">{baselineError}</p>}
            </section>
          </>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-gray-800 px-4 py-6 text-center text-xs text-gray-500 sm:px-6 lg:px-8">
        <p>Data by CoinGecko API. Assessment ≠ Investment recommendation.</p>
      </footer>
    </div>
  );
}
