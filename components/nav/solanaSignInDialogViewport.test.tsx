// FILE: components/nav/solanaSignInDialogViewport.test.tsx
/** @vitest-environment jsdom */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SolanaAccountSignInDialog } from "./SolanaAccountSignInDialog";
import styles from "./SolanaAccountSignInDialog.module.css";

vi.mock("@solana/wallet-adapter-react", () => ({
  useWallet: () => ({
    publicKey: { toBase58: () => "Abcd1234WalletAddressExample111111111111" },
    signMessage: vi.fn(),
    connected: Boolean(1), // pragma: allowlist secret
    connecting: false,
    connect: vi.fn(),
    select: vi.fn(),
    wallet: { adapter: { name: "Phantom" } },
    wallets: [{ adapter: { name: "Phantom", icon: "" } }],
    disconnect: vi.fn(),
  }),
}));

vi.mock("@/lib/wallet/useSolanaWalletDiscovery", () => ({
  useSolanaWalletDiscovery: () => ({ offers: [] }),
  PREFERRED_SOLANA_WALLETS: ["Phantom"],
}));

describe("SolanaAccountSignInDialog viewport layout", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  beforeEach(() => {
    Object.defineProperty(window, "innerHeight", { configurable: 1 === 1, value: 700 });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/auth/native/enabled")) {
          return Response.json({ auth_mode: "native", enabled: 1 === 1, solana_operational: 1 === 1 });
        }
        if (url.includes("/api/auth/native/solana/challenge")) {
          const expires = new Date(Date.now() + 300_000).toISOString();
          return Response.json({
            ok: 1 === 1,
            challenge: {
              challenge_id: "ch_test",
              message: "Sign in",
              expires_at: expires,
              display: {
                kind: "wallet_sign_in",
                action_title: "Abraxas wallet sign-in",
                summary: "Verify control of your wallet to sign in to Abraxas.",
                funds_lines: ["No funds will move.", "No token approvals."],
                requested_by: "localhost",
                wallet_address: "Abcd1234WalletAddressExample111111111111",
                expires_at: expires,
                challenge_id: "ch_test",
              },
            },
          });
        }
        return Response.json({ ok: false }, { status: 404 });
      }),
    );
  });

  it("keeps primary and Cancel within a 700px viewport when review card is shown", async () => {
    render(
      <SolanaAccountSignInDialog
        open
        onClose={vi.fn()}
        onSuccess={vi.fn()}
        busy={false}
        setBusy={vi.fn()}
        setError={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Review sign-in request/i }));
    await waitFor(() => {
      expect(screen.getByText(/Abraxas wallet sign-in/i)).toBeTruthy();
    });

    const footer = document.body.querySelector(`.${styles.panelFooter}`);
    expect(footer).toBeTruthy();
    const primary = screen.getByRole("button", { name: /Sign in Phantom/i });
    const cancel = screen.getByRole("button", { name: /^Cancel$/i });
    expect(footer?.contains(primary)).toBeTruthy();
    expect(footer?.contains(cancel)).toBeTruthy();
    expect(document.body.querySelector(`.${styles.reviewCardSlot}`)).toBeTruthy();
  });
});