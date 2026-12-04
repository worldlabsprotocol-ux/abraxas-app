import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/token-trust-check/assess/route";

vi.mock("@/lib/tokenTrustCheck/solanaMint", () => ({ inspectSolanaMint: vi.fn().mockResolvedValue({}) }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("makes no upstream request when the feature is disabled", async () => {
  vi.stubEnv("TOKEN_TRUST_CHECK_ENABLED", "0");
  const upstream = vi.fn();
  vi.stubGlobal("fetch", upstream);
  const result = await POST(new NextRequest("http://localhost/api/token-trust-check/assess", { method: "POST" }));
  expect(result.status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
});

it("reports upstream CoinGecko 400 as a retryable 502 without relaying provider text", async () => {
  vi.stubEnv("TOKEN_TRUST_CHECK_ENABLED", "1");
  vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_KEY", "test-fixture");
  vi.stubEnv("TOKEN_TRUST_CHECK_COINGECKO_API_PLAN", "pro");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    status: { error_code: 10010, error_message: "Provider message containing private configuration" },
  }, { status: 400 })));
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const response = await POST(new NextRequest("http://localhost/api/token-trust-check/assess", {
    method: "POST",
    body: JSON.stringify({ mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" }),
  }));
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({
    error: "CoinGecko market data is temporarily unavailable. Retry in a moment.",
    decision: "unavailable",
  });
  expect(warn).toHaveBeenCalledWith("[CoinGecko] Contract lookup failed", expect.objectContaining({
    status: 400, providerCode: 10010, category: "plan_mismatch", responseType: "json",
  }));
  expect(JSON.stringify(warn.mock.calls)).not.toContain("private configuration");
});
