import "server-only";

export function isTokenTrustCheckEnabled(): boolean {
  const plan = process.env.TOKEN_TRUST_CHECK_COINGECKO_API_PLAN?.trim().toLowerCase();
  return process.env.TOKEN_TRUST_CHECK_ENABLED === "1"
    && Boolean(process.env.TOKEN_TRUST_CHECK_COINGECKO_API_KEY?.trim())
    && (plan === "demo" || plan === "pro");
}
