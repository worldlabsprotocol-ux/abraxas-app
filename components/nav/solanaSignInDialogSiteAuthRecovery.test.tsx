// FILE: components/nav/solanaSignInDialogSiteAuthRecovery.test.tsx
/** @vitest-environment jsdom */

import { WalletReadyState } from "@solana/wallet-adapter-base";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SolanaAccountSignInDialog } from "./SolanaAccountSignInDialog";

const { connect, select, walletState } = vi.hoisted(() => {
  const state: {
    wallet: { adapter: { name: string } } | null;
    connect: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
  } = {
    wallet: null,
    connect: vi.fn(),
    select: vi.fn((name: string) => {
      state.wallet = { adapter: { name } };
    }),
  };
  return { connect: state.connect, select: state.select, walletState: state };
});

vi.mock("@solana/wallet-adapter-react", () => ({
  useWallet: () => ({
    publicKey: null,
    signMessage: vi.fn(),
    connected: false,
    connecting: false,
    connect,
    select,
    get wallet() {
      return walletState.wallet;
    },
    wallets: [
      {
        adapter: {
          name: "Phantom",
          readyState: WalletReadyState.Installed,
          publicKey: null,
          connected: false,
          icon: "",
        },
      },
    ],
    disconnect: vi.fn(),
  }),
}));

vi.mock("@/lib/wallet/waitForSolanaWalletAdapter", () => ({
  waitForSolanaWalletAdapter: vi.fn(async () => undefined),
  WalletDiscoveryTimeoutError: class WalletDiscoveryTimeoutError extends Error {},
}));

vi.mock("@/lib/wallet/useSolanaWalletDiscovery", () => ({
  useSolanaWalletDiscovery: () => ({
    offers: { Phantom: { status: "available" } },
  }),
  PREFERRED_SOLANA_WALLETS: ["Phantom", "Solflare"],
}));

describe("SolanaAccountSignInDialog Phantom site-auth recovery", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    connect.mockReset();
    select.mockReset();
    walletState.wallet = null;
    delete (window as Window & { phantom?: unknown }).phantom;
  });

  beforeEach(() => {
    select.mockImplementation((name: string) => {
      walletState.wallet = { adapter: { name } };
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/auth/native/enabled")) {
          return Response.json({ enabled: 1 === 1, solana_operational: 1 === 1, auth_mode: "native" });
        }
        return Response.json({ ok: false }, { status: 404 });
      }),
    );
  });

  it.each([
    [true, "/api/auth/native/solana/challenge"],
    [false, "/api/auth/wallet/solana/challenge"],
  ])("keeps the selected persistent-account intent (%s) separate from ephemeral wallet auth", async (persistentAccount, challengeUrl) => {
    (window as Window & { phantom?: unknown }).phantom = {
      solana: {
        isConnected: true,
        publicKey: { toBase58: () => "11111111111111111111111111111112" },
        signMessage: vi.fn(),
      },
    };
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/auth/native/enabled") {
        return Response.json({ enabled: true, solana_operational: true, auth_mode: "ephemeral_wallet" });
      }
      return Response.json({ ok: false, code: "native_account_auth_disabled" }, { status: 503 });
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<SolanaAccountSignInDialog open persistentAccount={persistentAccount} onClose={vi.fn()}
      onSuccess={vi.fn()} busy={false} setBusy={vi.fn()} setError={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Connect with Phantom/i }));
    fireEvent.click(await screen.findByRole("button", { name: /Review sign-in request/i }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === challengeUrl)).toBe(true));
    const calls = fetchMock.mock.calls.map(([url]) => url);
    expect(calls.filter((url) => String(url).endsWith("/challenge"))).toEqual([challengeUrl]);
    expect(calls.includes("/api/auth/native/enabled")).toBe(!persistentAccount);
  });

  it("skips connect when injectable Phantom is already site-authorized", async () => {
    (window as Window & { phantom?: { solana?: { isConnected: boolean; publicKey: { toBase58: () => string } } } }).phantom =
      {
        solana: {
          isConnected: 1 === 1,
          publicKey: { toBase58: () => "SiteAuthPhantom1111111111111111111111" },
        },
      };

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

    fireEvent.click(screen.getByRole("button", { name: /Connect with Phantom/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Review sign-in request/i })).toBeTruthy();
    });
    expect(connect).not.toHaveBeenCalled();
  });

  it("loads challenge on Review using injectable pubkey when React wallet context is empty", async () => {
    const injectableAddress = "11111111111111111111111111111112";
    (window as Window & { phantom?: { solana?: { isConnected: boolean; publicKey: { toBase58: () => string }; signMessage: () => Promise<{ signature: Uint8Array }> } } }).phantom =
      {
        solana: {
          isConnected: 1 === 1,
          publicKey: { toBase58: () => injectableAddress },
          signMessage: async () => ({ signature: new Uint8Array([1]) }),
        },
      };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/auth/native/enabled")) {
          return Response.json({ enabled: 1 === 1, solana_operational: 1 === 1, auth_mode: "native" });
        }
        if (url.includes("/api/auth/native/solana/challenge")) {
          const expires = new Date(Date.now() + 300_000).toISOString();
          return Response.json({
            ok: 1 === 1,
            challenge: {
              challenge_id: "ch_injectable",
              message: "Sign in",
              expires_at: expires,
              display: {
                kind: "wallet_sign_in",
                action_title: "Abraxas wallet sign-in",
                summary: "Verify control of your wallet to sign in to Abraxas.",
                funds_lines: ["No funds will move."],
                requested_by: "localhost",
                wallet_address: injectableAddress,
                expires_at: expires,
                challenge_id: "ch_injectable",
              },
            },
          });
        }
        return Response.json({ ok: false }, { status: 404 });
      }),
    );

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

    fireEvent.click(screen.getByRole("button", { name: /Connect with Phantom/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Review sign-in request/i })).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: /Review sign-in request/i }));
    await waitFor(() => {
      expect(screen.getByText(/Abraxas wallet sign-in/i)).toBeTruthy();
    });
    expect(connect).not.toHaveBeenCalled();
  });

  it("loads challenge when injectable is connected but pubkey is not readable until hydrate wait", async () => {
    const injectableAddress = "11111111111111111111111111111112";
    let releasePubkey = false;
    (window as Window & { phantom?: { solana?: Record<string, unknown> } }).phantom = {
      solana: {
        isConnected: 1 === 1,
        get publicKey() {
          if (!releasePubkey) return null;
          return { toBase58: () => injectableAddress };
        },
        signMessage: async () => ({ signature: new Uint8Array([4]) }),
        connect: vi.fn(async () => {
          throw new Error("Connection request already open in Phantom");
        }),
      },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/auth/native/enabled")) {
          return Response.json({ enabled: 1 === 1, solana_operational: 1 === 1, auth_mode: "native" });
        }
        if (url.includes("/api/auth/native/solana/challenge")) {
          const expires = new Date(Date.now() + 300_000).toISOString();
          return Response.json({
            ok: 1 === 1,
            challenge: {
              challenge_id: "ch_hydrate",
              message: "Sign in",
              expires_at: expires,
              display: {
                kind: "wallet_sign_in",
                action_title: "Abraxas wallet sign-in",
                summary: "Verify control of your wallet to sign in to Abraxas.",
                funds_lines: ["No funds will move."],
                requested_by: "localhost",
                wallet_address: injectableAddress,
                expires_at: expires,
                challenge_id: "ch_hydrate",
              },
            },
          });
        }
        return Response.json({ ok: false }, { status: 404 });
      }),
    );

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

    fireEvent.click(screen.getByRole("button", { name: /Connect with Phantom/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Review sign-in request/i })).toBeTruthy();
    });
    releasePubkey = 1 === 1;
    fireEvent.click(screen.getByRole("button", { name: /Review sign-in request/i }));
    await waitFor(() => {
      expect(screen.getByText(/Abraxas wallet sign-in/i)).toBeTruthy();
    });
    expect(connect).not.toHaveBeenCalled();
  });

  it("shows Review after duplicate connect rejection when recovery copy is shown", async () => {
    walletState.wallet = { adapter: { name: "Phantom" } };
    const walletErr = new Error("Connection request rejected");
    walletErr.name = "WalletConnectionError";
    connect.mockRejectedValueOnce(walletErr);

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

    fireEvent.click(screen.getByRole("button", { name: /Connect with Phantom/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Review sign-in request/i })).toBeTruthy();
    });
    expect(screen.getByRole("alert").textContent).toMatch(/already open in Phantom/i);
    expect(screen.queryByRole("button", { name: /^Try again$/i })).toBeNull();
  });
});