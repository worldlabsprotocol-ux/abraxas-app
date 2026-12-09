/**
 * Stage 2: Review Assessment
 * Display token identity, evidence, policy outcome, limitations
 */

"use client";

import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";

interface AssessmentReviewProps {
  assessment: TokenAssessmentResponse;
  mint: string;
  onProceedToVerify: () => void;
  onBack: () => void;
}

export function AssessmentReview({
  assessment,
  mint,
  onProceedToVerify,
  onBack,
}: AssessmentReviewProps) {
  const decisionColors = {
    sufficient_evidence: { bg: "bg-green-500/10", text: "text-green-300", border: "border-green-500/20" },
    limited_evidence: { bg: "bg-yellow-500/10", text: "text-yellow-300", border: "border-yellow-500/20" },
    inconclusive: { bg: "bg-yellow-500/10", text: "text-yellow-300", border: "border-yellow-500/20" },
    unavailable: { bg: "bg-gray-500/10", text: "text-gray-300", border: "border-gray-500/20" },
  };

  const colors = decisionColors[assessment.assessment.decision];
  const evidence = assessment.portable_evidence.evidence_manifest[0];
  const mintState = evidence?.onchain;

  return (
    <div className="space-y-6">
      {/* Token Identity */}
      <div>
        <h2 className="text-xl font-semibold text-gray-50">Assessment</h2>
        <p className="mt-1 text-sm text-gray-400">
          Mint: <code className="font-mono text-gray-300">{mint.substring(0, 20)}...</code>
        </p>
      </div>

      {/* Decision Card */}
      <div className={`rounded-lg border ${colors.border} ${colors.bg} p-4`}>
        <div className="flex items-center justify-between">
          <div>
            <p className={`font-semibold ${colors.text}`}>{assessment.assessment.label}</p>
            <p className="mt-1 text-sm text-gray-400">{assessment.assessment.summary}</p>
          </div>
          <div className="text-right">
            <p className="text-xs font-mono uppercase tracking-wider text-gray-500">
              {assessment.assessment.evidence_quality}
            </p>
          </div>
        </div>
      </div>

      <p className="rounded-lg border border-gray-800 bg-gray-950/80 px-3 py-2 text-xs text-gray-400">
        Provenance: <span className="text-emerald-300">On-chain</span> = Solana RPC facts ·{" "}
        <span className="text-sky-300">Market</span> = CoinGecko third-party data ·{" "}
        <span className="text-amber-300">Assessment</span> = policy conclusions that may remain uncertain.
        Receipt status stays <strong className="text-gray-200">Assessment Unsigned</strong> until issuer-authorized issuance.
      </p>

      {mintState && (
        <section className="space-y-3 rounded-lg border border-emerald-500/20 bg-gray-900 p-4">
          <h3 className="font-semibold text-emerald-200">On-chain facts (Solana RPC)</h3>
          <p className="text-sm text-gray-400">{mintState.program} · Mainnet · Finalized slot {mintState.slot}</p>
          <dl className="space-y-2 break-words text-sm">
            <div><dt>Decimals</dt><dd>{mintState.decimals}</dd></div>
            <div><dt>Supply in base units</dt><dd>{mintState.supply_base_units}</dd></div>
            <div><dt>Mint authority · can issue more tokens</dt><dd>{mintState.mint_authority ?? "None recorded"}</dd></div>
            <div><dt>Freeze authority · can freeze token accounts</dt><dd>{mintState.freeze_authority ?? "None recorded"}</dd></div>
            {mintState.program === "Token-2022" && (
              <div><dt>Mint extensions</dt><dd>{mintState.extensions.join(", ") || "None recorded"}</dd></div>
            )}
            {mintState.holder_concentration && (
              <>
                <div>
                  <dt>Top-10 account share of supply</dt>
                  <dd>
                    {mintState.holder_concentration.top10_share_of_supply === null
                      ? "Unavailable"
                      : `${(mintState.holder_concentration.top10_share_of_supply * 100).toFixed(2)}%`}
                  </dd>
                </div>
                <div>
                  <dt>Largest account share</dt>
                  <dd>
                    {mintState.holder_concentration.largest_account_share === null
                      ? "Unavailable"
                      : `${(mintState.holder_concentration.largest_account_share * 100).toFixed(2)}%`}
                  </dd>
                </div>
              </>
            )}
          </dl>
          <p className="text-xs text-gray-400">These account properties do not establish token safety.</p>
        </section>
      )}
      {evidence && (
        <div className="space-y-4">
          <div className="rounded-lg border border-sky-500/20 bg-gray-900 p-4">
            <h3 className="font-semibold text-sky-200">Market evidence (CoinGecko)</h3>

            {/* CoinGecko Data */}
            <div className="mt-4 space-y-3">
              {evidence.price_usd !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Price</span>
                  <span className="font-mono text-gray-50">
                    ${evidence.price_usd.toLocaleString(undefined, { maximumFractionDigits: 6 })}
                  </span>
                </div>
              )}

              {evidence.market_cap_usd !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Market Cap</span>
                  <span className="font-mono text-gray-50">
                    ${(evidence.market_cap_usd / 1e9).toFixed(2)}B
                  </span>
                </div>
              )}

              {evidence.volume_24h_usd !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">24h Volume</span>
                  <span className="font-mono text-gray-50">
                    ${(evidence.volume_24h_usd / 1e6).toFixed(2)}M
                  </span>
                </div>
              )}

              {evidence.price_change_24h_pct !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">24h Price Change</span>
                  <span className="font-mono text-gray-50">
                    {evidence.price_change_24h_pct >= 0 ? "+" : ""}
                    {evidence.price_change_24h_pct.toFixed(2)}%
                  </span>
                </div>
              )}

              {evidence.volume_to_market_cap_ratio !== null && (
                <div className="flex justify-between text-sm">
                  <span className="text-gray-400">Volume / Market Cap (liquidity proxy)</span>
                  <span className="font-mono text-gray-50">
                    {evidence.volume_to_market_cap_ratio.toFixed(4)}
                  </span>
                </div>
              )}

              <div className="flex justify-between text-xs text-gray-500">
                <span>Data Age</span>
                <span>
                  {new Date(evidence.observation_timestamp).toLocaleTimeString()}
                </span>
              </div>
            </div>
            <p className="mt-3 text-xs text-gray-500">
              Liquidity proxy is not DEX order-book depth. Market data can be stale or incomplete.
            </p>
          </div>

          {/* Findings */}
          {assessment.assessment.findings.length > 0 && (
            <div className="border-t border-gray-800 pt-4">
              <h4 className="text-sm font-semibold text-gray-50">Findings</h4>
              <ul className="mt-2 space-y-1 text-sm text-gray-400">
                {assessment.assessment.findings.map((finding, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="shrink-0">•</span>
                    <span>{finding}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Limitations */}
          {assessment.assessment.limitations.length > 0 && (
            <div className="border-t border-gray-800 pt-4">
              <h4 className="text-sm font-semibold text-gray-50">Limitations</h4>
              <ul className="mt-2 space-y-1 text-xs text-gray-500">
                {assessment.assessment.limitations.map((limitation, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="shrink-0">⚠</span>
                    <span>{limitation}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Attribution */}
          <div className="border-t border-gray-800 pt-4">
            <p className="text-xs text-gray-500">
              {assessment.portable_evidence.attribution}
            </p>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3 border-t border-gray-800 pt-6">
        <button
          onClick={onBack}
          className="flex-1 rounded-lg border border-gray-700 px-4 py-2 text-sm font-semibold text-gray-300 hover:bg-gray-900/50 transition-colors"
        >
          ← Back
        </button>
        <button
          onClick={onProceedToVerify}
          data-primary
          className="flex-1 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
        >
          Verify Evidence →
        </button>
      </div>
    </div>
  );
}
