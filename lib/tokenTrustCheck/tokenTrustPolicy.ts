/**
 * Token Trust Assessment Policy — Deterministic, Versioned, Transparent
 *
 * This policy applies a consistent evaluation to Solana token evidence.
 * Policy outcome classifies the available observations, not financial safety.
 *
 * Version: token-trust-policy-v1
 * Last Updated: December 3, 2026
 */

export const TOKEN_TRUST_POLICY_VERSION = "token-trust-policy-v1" as const;

export type TokenTrustAssessmentDecision =
  | "sufficient_evidence"
  | "limited_evidence"
  | "inconclusive"
  | "unavailable";

export type TokenTrustAssessmentExplanation = {
  decision: TokenTrustAssessmentDecision;
  summary: string;
  findings: string[];
  limitations: string[];
  evidence_quality: "high" | "medium" | "low";
  policy_version: typeof TOKEN_TRUST_POLICY_VERSION;
};

export interface TokenEvidenceSnapshot {
  solana_mint: string;
  network: "mainnet" | "devnet" | "testnet";
  coingecko_id: string | null;
  token_name: string | null;
  token_symbol: string | null;
  current_price_usd: number | null;
  price_retrieved_at: string | null;
  market_cap_usd: number | null;
  trading_volume_24h_usd: number | null;
  /** 24h price change percent from CoinGecko market_data, when present. */
  price_change_24h_pct: number | null;
  /**
   * Volume / market-cap ratio used as a market-activity liquidity proxy.
   * This is not DEX order-book depth.
   */
  volume_to_market_cap_ratio: number | null;
  liquidity_available: boolean;
  data_freshness_minutes: number | null;
  observation_timestamp: string;
  source: "coingecko";
  retrieval_error: string | null;
}

/**
 * Evaluate token evidence against policy.
 *
 * Policy Decision Logic:
 *
 * SUFFICIENT_EVIDENCE (High confidence in observations):
 * - Token identity verified (CoinGecko ID matches mint)
 * - Price data available and recent (< 1 hour old)
 * - 24h trading volume recorded
 * - Market cap available
 * - No retrieval errors
 *
 * LIMITED_EVIDENCE (Partial observations):
 * - Token identity verified
 * - Price data available but stale (1-24 hours)
 * OR missing volume/market cap
 * - No critical errors
 *
 * INCONCLUSIVE (Partial or uncertain observations):
 * - Token identity unverified (CoinGecko ID not found)
 * - Multiple missing data points
 * - Price outdated (> 24 hours)
 * - Retrieval errors present
 *
 * UNAVAILABLE (Cannot evaluate):
 * - Major retrieval failure
 * - No token identity found
 * - No market data possible
 */
export function evaluateTokenTrust(
  evidence: TokenEvidenceSnapshot,
): TokenTrustAssessmentExplanation {
  const findings: string[] = [];
  const limitations: string[] = [];

  // Check token identity (third-party market registry)
  if (evidence.coingecko_id && evidence.token_name && evidence.token_symbol) {
    findings.push(
      `[Market] Token identity on CoinGecko: ${evidence.token_name} (${evidence.token_symbol})`,
    );
  } else {
    findings.push(`[Market] Token identity not found on CoinGecko for mint: ${evidence.solana_mint}`);
  }

  // Check price data freshness
  if (evidence.current_price_usd !== null && evidence.price_retrieved_at) {
    const priceAgeMinutes = evidence.data_freshness_minutes ?? 999;
    if (priceAgeMinutes < 60) {
      findings.push(
        `[Market] Current price: $${evidence.current_price_usd.toFixed(6)} (${priceAgeMinutes}min old)`,
      );
    } else if (priceAgeMinutes < 1440) {
      findings.push(
        `[Market] Price available but ${Math.floor(priceAgeMinutes / 60)}h old: $${evidence.current_price_usd.toFixed(6)}`,
      );
      limitations.push("Price data is older than 1 hour — market conditions may have changed.");
    } else {
      findings.push("[Market] Price data is stale (> 24 hours old).");
      limitations.push("Price data is not current — cannot assess recent market activity.");
    }
  } else {
    findings.push("[Market] No price data available.");
    limitations.push("Price information is not available from CoinGecko.");
  }

  // Check market cap
  if (evidence.market_cap_usd !== null) {
    findings.push(
      `[Market] Market cap: $${evidence.market_cap_usd.toLocaleString("en-US", { maximumFractionDigits: 0 })}`,
    );
  } else {
    findings.push("[Market] Market cap not available.");
    limitations.push("Market capitalization data is not available.");
  }

  // Check 24h volume
  if (evidence.trading_volume_24h_usd !== null && evidence.trading_volume_24h_usd > 0) {
    findings.push(
      `[Market] 24h trading volume: $${evidence.trading_volume_24h_usd.toLocaleString("en-US", { maximumFractionDigits: 0 })}`,
    );
  } else {
    findings.push("[Market] 24h trading volume not available or zero.");
    limitations.push("Trading volume data is not available — cannot assess market activity.");
  }

  // 24h price change (market risk context)
  if (evidence.price_change_24h_pct !== null && Number.isFinite(evidence.price_change_24h_pct)) {
    const change = evidence.price_change_24h_pct;
    findings.push(
      `[Market] 24h price change: ${change >= 0 ? "+" : ""}${change.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`,
    );
    if (Math.abs(change) >= 20) {
      limitations.push(
        "24h price move is large (≥20%). Treat short-window volatility as uncertain market risk context, not a safety verdict.",
      );
    }
  } else {
    findings.push("[Market] 24h price change not available.");
    limitations.push("Short-window price change was not provided by CoinGecko for this observation.");
  }

  // Liquidity proxy from volume / market cap (not order-book depth)
  if (
    evidence.volume_to_market_cap_ratio !== null &&
    Number.isFinite(evidence.volume_to_market_cap_ratio) &&
    evidence.liquidity_available
  ) {
    findings.push(
      `[Market] Volume/market-cap ratio (liquidity proxy): ${evidence.volume_to_market_cap_ratio.toLocaleString("en-US", { maximumFractionDigits: 4 })}`,
    );
    limitations.push(
      "Liquidity is inferred from CoinGecko volume relative to market cap. This is not verified DEX depth or slippage.",
    );
  } else if (evidence.liquidity_available) {
    findings.push("[Market] Trading volume present; volume/market-cap ratio unavailable.");
    limitations.push(
      "Liquidity proxy could not be computed. Volume alone does not prove deep or safe markets.",
    );
  } else {
    findings.push("[Market] Liquidity proxy unavailable for this observation.");
    limitations.push(
      "No verified order-book liquidity field is returned by the CoinGecko Solana contract endpoint used here.",
    );
  }

  // Check retrieval errors
  if (evidence.retrieval_error) {
    findings.push(`[Market] Retrieval error: ${evidence.retrieval_error}`);
    limitations.push(`API error during data retrieval: ${evidence.retrieval_error}`);
  }

  // Decide overall assessment
  let decision: TokenTrustAssessmentDecision;
  let summary: string;
  let evidence_quality: "high" | "medium" | "low";

  const hasTokenIdentity = !!evidence.coingecko_id;
  const hasRecentPrice = evidence.current_price_usd !== null && (evidence.data_freshness_minutes ?? 999) < 60;
  const hasVolume = evidence.trading_volume_24h_usd !== null && evidence.trading_volume_24h_usd > 0;
  const hasMarketCap = evidence.market_cap_usd !== null;
  const hasErrors = !!evidence.retrieval_error;

  if (!hasTokenIdentity || hasErrors) {
    decision = "unavailable";
    summary =
      "Cannot complete assessment. Token identity is not verified, or significant data retrieval errors occurred.";
    evidence_quality = "low";
  } else if (hasRecentPrice && hasVolume && hasMarketCap && !hasErrors) {
    decision = "sufficient_evidence";
    summary =
      "Sufficient evidence available. Token identity verified, with current price, trading volume, and market cap data.";
    evidence_quality = "high";
  } else if (hasRecentPrice && (hasVolume || hasMarketCap)) {
    decision = "limited_evidence";
    summary = "Limited evidence available. Token identity verified with partial market data.";
    evidence_quality = "medium";
  } else {
    decision = "inconclusive";
    summary = "Inconclusive. Insufficient market data to form a complete assessment.";
    evidence_quality = "low";
  }

  // Mandatory provenance + disclaimer
  limitations.push(
    "Labels: [On-chain] = Solana RPC facts; [Market] = CoinGecko third-party market data; unlabeled assessment text is a policy conclusion that can remain uncertain.",
  );
  limitations.push(
    "This assessment reflects available observations only. It does not establish financial safety, profitability, legitimacy, or freedom from fraud. Never treat this assessment as an investment recommendation.",
  );

  return {
    decision,
    summary,
    findings,
    limitations,
    evidence_quality,
    policy_version: TOKEN_TRUST_POLICY_VERSION,
  };
}

/**
 * Classify decision to user-friendly label.
 */
export function classifyDecisionForDisplay(decision: TokenTrustAssessmentDecision): {
  label: string;
  description: string;
  color: "green" | "yellow" | "red" | "gray";
} {
  switch (decision) {
    case "sufficient_evidence":
      return {
        label: "Sufficient Evidence",
        description: "Token identity verified with current market data available.",
        color: "green",
      };
    case "limited_evidence":
      return {
        label: "Limited Evidence",
        description: "Token identity verified with partial market data.",
        color: "yellow",
      };
    case "inconclusive":
      return {
        label: "Inconclusive",
        description: "Insufficient market data for complete assessment.",
        color: "yellow",
      };
    case "unavailable":
      return {
        label: "Assessment Unavailable",
        description: "Cannot complete assessment. Token not found or data retrieval failed.",
        color: "gray",
      };
  }
}
