// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";
import AccountPage from "@/app/account/page";

vi.mock("@/components/sui/SuiAuthProvider", () => ({ useSuiAuth: () => ({ isAuthenticated: false }) }));
vi.mock("@/components/sui/HolderAccessPanel", () => ({ HolderAccessPanel: () => <p>Holder sign-in controls</p> }));
vi.mock("@/components/redesign/RedesignPage", () => ({ RedesignPage: ({ children }: { children: ReactNode }) => <main>{children}</main> }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("recognizes a signed-in native account without requiring Passport sign-in", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    native_account: { authenticated: true, account_id: "account-a" },
  })));
  render(<QueryClientProvider client={new QueryClient()}><AccountPage /></QueryClientProvider>);
  expect((await screen.findByText("You’re signed in to your Abraxas account.")).textContent).toContain("signed in");
  expect(screen.queryByText("Holder sign-in controls")).toBeNull();
  expect(screen.getByRole("link", { name: "Go to applications" }).getAttribute("href")).toBe("/account/applications");
  expect(screen.queryByRole("link", { name: "View details" })).toBeNull();
});

it("does not present a temporary wallet session as a persistent account", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    native_account: { authenticated: true, account_id: null },
    wallet_auth: { authenticated: true },
  })));
  render(<QueryClientProvider client={new QueryClient()}><AccountPage /></QueryClientProvider>);
  expect(await screen.findByRole("link", { name: "Sign in with your wallet" })).toBeTruthy();
  expect(screen.queryByText("You’re signed in to your Abraxas account.")).toBeNull();
});
