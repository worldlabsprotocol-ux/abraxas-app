import { expect, it } from "vitest";
import { inspectSolanaMint } from "./solanaMint";
import { resolveTokenEvidence } from "./coingeckoIntegration";

const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

it.runIf(process.env.RUN_LIVE_TOKEN_TRUST_TESTS === "1")("retrieves finalized USDC mint state and mint-bound CoinGecko data", async () => {
  const [rpc, market] = await Promise.all([inspectSolanaMint(mint), resolveTokenEvidence(mint)]);
  expect(rpc).toMatchObject({ address: mint, commitment: "finalized", program: "SPL Token", decimals: 6 });
  expect(market.retrieval_error).toBeNull();
  expect(market.coingecko_id).toBe("usd-coin");
  expect(market.current_price_usd).toBeGreaterThan(0);
}, 20000);
