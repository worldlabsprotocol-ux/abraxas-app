// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartnerTrustExecutionHolderClient } from "./PartnerTrustExecutionHolderClient";

const { signMessage, signIn } = vi.hoisted(() => ({
  signMessage: vi.fn(),
  signIn: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("challenge_id=fixture-challenge"),
}));
vi.mock("@solana/wallet-adapter-react", () => ({
  useWallet: () => ({ connected: true, publicKey: { toBase58: () => "fixture-wallet" }, signMessage }),
}));
vi.mock("@/lib/auth/ephemeralWallet/clientSignIn", () => ({
  completeEphemeralWalletSignIn: signIn,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signIn.mockReset();
});

it.each([true, false])("gates authorization on the authenticated wallet session (matching: %s)", async (matching) => {
  let verified = false;
  signIn.mockImplementation(async () => {
    verified = true;
    return { ok: true, walletAddress: "fixture-wallet" };
  });
  const fetch = vi.fn(async (path: string) => {
    if (path === "/api/auth/wallet/session") {
      return Response.json({ authenticated: verified, wallet_address: matching ? "fixture-wallet" : "other-wallet" });
    }
    return Response.json({ challenge: { status: "pending" } });
  });
  vi.stubGlobal("fetch", fetch);
  render(<PartnerTrustExecutionHolderClient />);
  fireEvent.click(screen.getByRole("button", { name: "Verify wallet control" }));

  if (matching) {
    expect(await screen.findByRole("button", { name: "Sign authorization" })).toBeTruthy();
    expect(fetch).toHaveBeenCalledWith("/api/v1/partner-flow/trust-execution/challenge/fixture-challenge", expect.anything());
  } else {
    expect(await screen.findByText("The verified wallet session is unavailable. Verify wallet control again.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign authorization" })).toBeNull();
  }
  expect(signIn).toHaveBeenCalledWith({ walletAddress: "fixture-wallet", signMessage });
});
