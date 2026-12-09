import "server-only";
import { isValidSolanaMint } from "./mintAddress";
/**
 * CoinGecko Solana Token API Integration
 *
 * Server-side only. API key stored in environment variables.
 * Never expose credentials to browser.
 *
 * Supported Endpoints:
 * - GET https://api.coingecko.com/api/v3/coins/{id}
 * - GET https://api.coingecko.com/api/v3/coins/solana/contract/{contract_address}
 */

import type { TokenEvidenceSnapshot } from "./tokenTrustPolicy";

export interface CoinGeckoTokenData {
  id: string;
  symbol: string;
  name: string;
  platforms?: Record<string, string>;
  market_data?: {
    current_price?: {
      usd: number;
    };
    market_cap?: {
      usd: number | null;
    };
    total_volume?: {
      usd: number | null;
    };
    price_change_percentage_24h?: number | null;
    last_updated?: string;
  };
}

type CoinGeckoApiConfig = { baseUrl: string; headers: Record<string, string> };

export interface CoinGeckoFailure {
  status: number;
  providerCode: number | null;
  category: "plan_mismatch" | "invalid_key" | "missing_key" | "other";
  responseType: "json" | "other";
  plan: "demo" | "pro";
  authenticatedRequest: boolean;
}

class CoinGeckoRequestError extends Error {
  constructor(readonly failure: CoinGeckoFailure) {
    super(`CoinGecko API error: ${failure.status}`);
  }
}

async function diagnoseResponse(response: Response, api: CoinGeckoApiConfig): Promise<CoinGeckoFailure> {
  const responseType = response.headers.get("content-type")?.toLowerCase().includes("application/json")
    ? "json" : "other";
  const body = responseType === "json" ? await response.json().catch(() => null) : null;
  const code = body?.status?.error_code ?? body?.error_code;
  const providerCode = /^\d{3,5}$/.test(String(code)) ? Number(code) : null;
  const detail = [body?.status?.error_message, body?.error, body?.message].find((value) => typeof value === "string") ?? "";
  let category: CoinGeckoFailure["category"] = "other";
  if (providerCode === 10010 || providerCode === 10011 || /(?:pro-api|demo-api|pro api key|demo api key)/i.test(detail)) {
    category = "plan_mismatch";
  } else if (/invalid.*api key/i.test(detail)) {
    category = "invalid_key";
  } else if (providerCode === 10002 || /missing.*api key/i.test(detail)) {
    category = "missing_key";
  }
  return {
    status: response.status,
    providerCode,
    category,
    responseType,
    plan: api.baseUrl.includes("pro-api.") ? "pro" : "demo",
    authenticatedRequest: Object.keys(api.headers).length > 0,
  };
}

export function resolveCoinGeckoApiConfig(
  env: Partial<Record<"COINGECKO_API_KEY" | "COINGECKO_API_PLAN", string>> = {
    COINGECKO_API_KEY: process.env.TOKEN_TRUST_CHECK_COINGECKO_API_KEY,
    COINGECKO_API_PLAN: process.env.TOKEN_TRUST_CHECK_COINGECKO_API_PLAN,
  },
): CoinGeckoApiConfig {
  const apiKey = env.COINGECKO_API_KEY?.trim();
  const plan = env.COINGECKO_API_PLAN?.trim().toLowerCase();
  if (plan && plan !== "demo" && plan !== "pro") {
    throw new Error("COINGECKO_API_PLAN must be 'demo' or 'pro'");
  }
  if (!plan || plan === "demo") {
    return { baseUrl: "https://api.coingecko.com/api/v3", headers: apiKey ? { "x-cg-demo-api-key": apiKey } : {} };
  }
  return { baseUrl: "https://pro-api.coingecko.com/api/v3", headers: apiKey ? { "x-cg-pro-api-key": apiKey } : {} };
}

/**
 * Fetch token data from CoinGecko by contract address (Solana mint).
 *
 * This is the most accurate lookup for Solana tokens.
 * Returns null if token not found.
 */
export async function fetchCoinGeckoByMint(mint: string): Promise<CoinGeckoTokenData | null> {
  if (!isValidSolanaMint(mint)) {
    return null;
  }

  const api = resolveCoinGeckoApiConfig();
  // CoinGecko endpoint for Solana contract lookup
  const url = new URL(`${api.baseUrl}/coins/solana/contract/${mint}`);

  const response = await fetch(url.toString(), {
    headers: {
      ...api.headers,
      "Accept": "application/json",
      "User-Agent": "Abraxas-Token-Trust-Check/1.0",
    },
    signal: AbortSignal.timeout(10000),
    redirect: "error",
  });

  if (response.status === 404) {
    return null; // Token not found
  }

  if (!response.ok) {
    throw new CoinGeckoRequestError(await diagnoseResponse(response, api));
  }

  const data = (await response.json()) as CoinGeckoTokenData;
  if (data?.platforms?.solana !== mint) {
    throw new Error("CoinGecko response did not bind the requested Solana mint");
  }
  return data;
}

/**
 * Convert CoinGecko API response to normalized TokenEvidenceSnapshot.
 *
 * Handles missing data gracefully, ensuring predictable assessment behavior.
 */
export function normalizeCoinGeckoData(
  mint: string,
  data: CoinGeckoTokenData | null,
  error: string | null = null,
): TokenEvidenceSnapshot & { coingecko_contract_address: string | null } {
  const now = new Date();

  if (!data || error) {
    return {
      solana_mint: mint,
      network: "mainnet",
      coingecko_id: null,
      coingecko_contract_address: null,
      token_name: null,
      token_symbol: null,
      current_price_usd: null,
      price_retrieved_at: null,
      market_cap_usd: null,
      trading_volume_24h_usd: null,
      price_change_24h_pct: null,
      volume_to_market_cap_ratio: null,
      liquidity_available: false,
      data_freshness_minutes: null,
      observation_timestamp: now.toISOString(),
      source: "coingecko",
      retrieval_error: error || "Token not found on CoinGecko",
    };
  }

  if ([data.id, data.name, data.symbol].some((value) => typeof value !== "string" || !value.trim())) {
    throw new Error("CoinGecko response missing token identity fields");
  }
  const marketData = data.market_data;
  const price = marketData?.current_price?.usd ?? null;
  const marketCap = marketData?.market_cap?.usd ?? null;
  const volume = marketData?.total_volume?.usd ?? null;
  const priceChange = marketData?.price_change_percentage_24h ?? null;
  if ([price, marketCap, volume, priceChange].some((value) => value !== null && !Number.isFinite(value))) {
    throw new Error("CoinGecko response contains invalid market observations");
  }
  const parsedTimestamp = typeof marketData?.last_updated === "string"
    ? Date.parse(marketData.last_updated)
    : NaN;
  const priceTimestamp = Number.isFinite(parsedTimestamp) && parsedTimestamp <= now.getTime()
    ? new Date(parsedTimestamp)
    : null;
  const freshness =
    price !== null && priceTimestamp ? Math.floor((now.getTime() - priceTimestamp.getTime()) / (1000 * 60)) : null;
  const volumeToMcap =
    volume !== null && marketCap !== null && marketCap > 0 ? volume / marketCap : null;
  // Proxy only: positive 24h volume implies reported market activity, not order-book depth.
  const liquidityAvailable = volume !== null && volume > 0;

  return {
    solana_mint: mint,
    network: "mainnet",
    coingecko_id: data.id,
    coingecko_contract_address: data.platforms?.solana ?? null,
    token_name: data.name,
    token_symbol: data.symbol.toUpperCase(),
    current_price_usd: price,
    price_retrieved_at: priceTimestamp?.toISOString() ?? null,
    market_cap_usd: marketCap,
    trading_volume_24h_usd: volume,
    price_change_24h_pct: priceChange,
    volume_to_market_cap_ratio: volumeToMcap,
    liquidity_available: liquidityAvailable,
    data_freshness_minutes: freshness,
    observation_timestamp: now.toISOString(),
    source: "coingecko",
    retrieval_error: null,
  };
}

/**
 * Complete token lookup and normalization workflow.
 *
 * Uses the exact Solana contract lookup and preserves the upstream failure type.
 */
export async function resolveTokenEvidence(mint: string): Promise<TokenEvidenceSnapshot & {
  coingecko_contract_address: string | null;
  retrieval_failure?: "not_found" | "upstream";
  upstream_diagnostic?: CoinGeckoFailure;
}> {
  if (!isValidSolanaMint(mint)) {
    return normalizeCoinGeckoData(mint, null, "Invalid Solana mint address format");
  }

  try {
    // Primary lookup: by contract address
    const data = await fetchCoinGeckoByMint(mint);

    if (data) {
      return normalizeCoinGeckoData(mint, data);
    }

    return {
      ...normalizeCoinGeckoData(mint, null, "Token not found on CoinGecko for this mint address"),
      retrieval_failure: "not_found",
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return {
      ...normalizeCoinGeckoData(mint, null, message),
      retrieval_failure: "upstream",
      upstream_diagnostic: error instanceof CoinGeckoRequestError ? error.failure : undefined,
    };
  }
}
