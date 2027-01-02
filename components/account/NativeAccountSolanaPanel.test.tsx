// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NativeAccountSolanaPanel } from "./NativeAccountSolanaPanel";

vi.mock("@solana/wallet-adapter-react", () => ({ useWallet: () => ({ publicKey: null }) }));
vi.mock("@/components/nav/SolanaAccountSignInDialog", () => ({ SolanaAccountSignInDialog: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const activeSession = () => Response.json({
  authenticated: true, account_id: "account-a", wallet_address: "wallet-a", solana_network: "devnet",
});

it("offers a status retry during an outage without forcing another wallet sign-in", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: false }, { status: 503 }))
    .mockResolvedValueOnce(activeSession());
  vi.stubGlobal("fetch", fetchMock);
  render(<NativeAccountSolanaPanel applicationsHub />);
  expect((await screen.findByRole("alert")).textContent).toContain("couldn’t check your session");
  expect(screen.queryByRole("button", { name: "Sign in to Abraxas account" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry account check" }));
  expect(await screen.findByText("Signed in.")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it("keeps sign-out available and reports failure when the server cannot end the session", async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(activeSession())
    .mockResolvedValueOnce(Response.json({ ok: false }, { status: 503 }));
  vi.stubGlobal("fetch", fetchMock);
  render(<NativeAccountSolanaPanel applicationsHub />);
  fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
  expect((await screen.findByRole("alert")).textContent).toContain("couldn’t sign you out");
  expect(screen.getByText("Signed in.")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
});

it("explains an intentionally disabled native account without retry or ephemeral fallback", async () => {
  const request = vi.fn().mockResolvedValue(
    Response.json({ ok: false, code: "native_account_auth_disabled" }, { status: 503 }),
  );
  vi.stubGlobal("fetch", request);
  render(<NativeAccountSolanaPanel applicationsHub />);
  await screen.findByText(/Account sign-in is not available here/);
  expect(screen.queryByRole("button", { name: "Retry account check" })).toBeNull();
  expect(request).toHaveBeenCalledExactlyOnceWith("/api/auth/native/session", {
    credentials: "same-origin", cache: "no-store",
  });
});
