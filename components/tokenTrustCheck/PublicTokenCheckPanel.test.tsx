// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildTokenAssessment } from "@/lib/tokenTrustCheck/assessment";
import type { SolanaMintObservation } from "@/lib/tokenTrustCheck/solanaMint";
import type { TokenEvidenceSnapshot } from "@/lib/tokenTrustCheck/tokenTrustPolicy";
import {
  PUBLIC_TOKEN_CHECK_USDC_MINT,
  PublicTokenCheckPanel,
} from "./PublicTokenCheckPanel";

Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

const mint = PUBLIC_TOKEN_CHECK_USDC_MINT;
const observedAt = "2026-12-03T12:00:00.000Z";
const snapshot: TokenEvidenceSnapshot & { coingecko_contract_address: string } = {
  solana_mint: mint,
  network: "mainnet",
  coingecko_id: "usd-coin",
  coingecko_contract_address: mint,
  token_name: "USDC",
  token_symbol: "usdc",
  current_price_usd: 1,
  price_retrieved_at: observedAt,
  market_cap_usd: 100,
  trading_volume_24h_usd: 50,
  liquidity_available: false,
  data_freshness_minutes: 0,
  observation_timestamp: observedAt,
  source: "coingecko",
  retrieval_error: null,
};
const onchain: SolanaMintObservation = {
  source: "solana_rpc",
  network: "mainnet",
  commitment: "finalized",
  address: mint,
  slot: 100,
  program: "SPL Token",
  owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  decimals: 6,
  supply_base_units: "1000000",
  mint_authority: null,
  freeze_authority: null,
  extensions: [],
  genesis_hash: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  observed_at: observedAt,
};

function mockJson(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("PublicTokenCheckPanel", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("runs a no-wallet public check for a valid mint and shows evidence", async () => {
    const assessment = buildTokenAssessment(snapshot, onchain);
    vi.mocked(fetch).mockResolvedValueOnce(mockJson(200, assessment) as Response);

    render(<PublicTokenCheckPanel showPassportCue />);
    expect(screen.getByTestId("public-token-check")).toBeVisible();
    expect(screen.getByText(/No wallet connection required/i)).toBeVisible();

    fireEvent.change(screen.getByTestId("public-token-check-mint"), { target: { value: mint } });
    fireEvent.click(screen.getByTestId("public-token-check-submit"));

    await waitFor(() => expect(screen.getByTestId("public-token-check-result")).toBeVisible());
    expect(fetch).toHaveBeenCalledWith("/api/token-trust-check/assess", expect.objectContaining({
      method: "POST",
      credentials: "omit",
      body: JSON.stringify({ mint }),
    }));
    expect(screen.getByText(/not token safety/i)).toBeVisible();
    expect(screen.getByText("Technical details · full assessment")).toBeVisible();
    expect(screen.getByText("Technical details · verify evidence integrity")).toBeVisible();
    expect(screen.getByLabelText("Evidence-backed summary")).toBeVisible();
  });

  it("rejects invalid mint input before calling the API", async () => {
    render(<PublicTokenCheckPanel />);
    fireEvent.change(screen.getByTestId("public-token-check-mint"), { target: { value: "not-a-mint" } });
    fireEvent.click(screen.getByTestId("public-token-check-submit"));

    await waitFor(() => expect(screen.getByTestId("public-token-check-error")).toHaveTextContent(/valid Solana/i));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("surfaces live unavailable and keeps the recorded demo path available", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(mockJson(503, {
      error: "Token assessments are unavailable in this environment.",
    }) as Response);

    render(<PublicTokenCheckPanel />);
    fireEvent.click(screen.getByTestId("public-token-check-try-usdc"));

    await waitFor(() => expect(screen.getByTestId("public-token-check-error")).toBeVisible());
    expect(screen.getByTestId("public-token-check-recorded-usdc")).toBeVisible();
    expect(screen.getByTestId("public-token-check-submit")).toHaveTextContent(/Retry/i);
  });

  it("labels recorded USDC demo evidence so it cannot be confused with a live assessment", async () => {
    render(<PublicTokenCheckPanel />);
    fireEvent.click(screen.getByTestId("public-token-check-recorded-usdc"));
    await waitFor(() => expect(screen.getByTestId("public-token-check-result")).toBeVisible());
    expect(screen.getByTestId("public-token-check-result")).toHaveAttribute("data-evidence-source", "recorded-demo");
    expect(screen.getByTestId("public-token-check-recorded-notice")).toHaveTextContent(/Recorded demo evidence/i);
    expect(screen.getByTestId("public-token-check-recorded-notice")).toHaveTextContent(/not a live assessment/i);
    expect(screen.queryByTestId("public-token-check-live-notice")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("labels successful API responses as live observations", async () => {
    const assessment = buildTokenAssessment(snapshot, onchain);
    vi.mocked(fetch).mockResolvedValueOnce(mockJson(200, assessment) as Response);
    render(<PublicTokenCheckPanel />);
    fireEvent.click(screen.getByTestId("public-token-check-try-usdc"));
    await waitFor(() => expect(screen.getByTestId("public-token-check-result")).toBeVisible());
    expect(screen.getByTestId("public-token-check-result")).toHaveAttribute("data-evidence-source", "live");
    expect(screen.getByTestId("public-token-check-live-notice")).toHaveTextContent(/Live observation/i);
    expect(fetch).toHaveBeenCalledWith("/api/token-trust-check/assess", expect.objectContaining({
      credentials: "omit",
    }));
  });

  it("keeps Passport cue optional and never mounts wallet connect on the public panel", () => {
    render(<PublicTokenCheckPanel showPassportCue />);
    expect(screen.getByRole("link", { name: /Your Passport|Open Passport/i })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Connect wallet/i })).toBeNull();
  });

  it("omits Passport cue by default so host pages own the secondary CTA", () => {
    render(<PublicTokenCheckPanel />);
    expect(screen.queryByRole("link", { name: /Your Passport|Open Passport/i })).toBeNull();
  });

  it("clears state when starting another check", async () => {
    const assessment = buildTokenAssessment(snapshot, onchain);
    vi.mocked(fetch).mockResolvedValueOnce(mockJson(200, assessment) as Response);
    render(<PublicTokenCheckPanel />);
    fireEvent.change(screen.getByTestId("public-token-check-mint"), { target: { value: mint } });
    fireEvent.click(screen.getByTestId("public-token-check-submit"));
    await waitFor(() => expect(screen.getByTestId("public-token-check-result")).toBeVisible());

    fireEvent.click(screen.getByTestId("public-token-check-another"));
    expect(screen.queryByTestId("public-token-check-result")).toBeNull();
    expect(screen.getByTestId("public-token-check-mint")).toHaveValue("");
  });
});
