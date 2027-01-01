// @vitest-environment jsdom
// FILE: lib/home/homeClarityBatch1.test.ts
// Regression guards for Homepage Clarity Batch 1 + Phase 6 nav alignment.

import "@testing-library/jest-dom/vitest";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { METRICS_ERROR } from "@/lib/activation/activationCopy";
import { AbraxasBootScreen, BOOT_DISMISSED_SESSION_KEY } from "@/components/redesign/AbraxasBootScreen";
import { HomeLiveStats } from "@/components/home/HomeLiveStats";
import { RedesignNav } from "@/components/redesign/RedesignNav";

const ROOT = resolve(__dirname, "../..");

function read(rel: string): string {
  const path = resolve(ROOT, rel);
  expect(existsSync(path), `missing protected file: ${rel}`).toBe(true);
  return readFileSync(path, "utf8");
}

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock("next/image", () => ({
  default: () => null,
}));

vi.mock("@/components/sui/SuiAuthProvider", () => ({
  useSuiAuthOptional: () => null,
}));

vi.mock("@/components/LanguageSelector", () => ({
  LanguageSelector: () => null,
}));

vi.mock("@/components/sui/NavProfileMenu", () => ({
  NavProfileMenu: () => null,
  NavSignInButton: () => React.createElement("button", { type: "button" }, "Sign in"),
}));

vi.mock("@/components/nav/PublicNavConnectButton", () => ({
  PublicNavConnectButton: () => React.createElement("a", { href: "/#build-with-abraxas" }, "Get started"),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("homepage clarity batch 1 static guards", () => {
  it("aligns homepage metadata to plain-language customer value", () => {
    const page = read("app/page.tsx");
    expect(page).toContain("Approve actions and prove them independently");
    expect(page).toContain("keep proof of those decisions");
    expect(page).not.toContain("RWA Verification App. Real World Asset Tokenization");
  });

  it("removes broken flagship registry back link", () => {
    const flagship = read("app/flagship/page.tsx");
    expect(flagship).toContain('href="/"');
    expect(flagship).toContain("← Back to home");
    expect(flagship).not.toContain("/#registry");
  });

  it("replaces null Suspense fallbacks on touched routes", () => {
    const passport = read("app/passport/page.tsx");
    const passportClient = read("app/passport/PassportPageClient.tsx");
    expect(passport).toContain("AccountAccessFirstPaint");
    expect(passportClient).toContain("AccountAccessFirstPaint");
    expect(passport).not.toMatch(/Suspense fallback=\{null\}/);
    expect(passportClient).not.toMatch(/Suspense fallback=\{null\}/);

    for (const route of [
      "app/cielo/pay/page.tsx",
      "app/cielo/status/page.tsx",
      "app/cielo/receipt/page.tsx",
    ]) {
      const src = read(route);
      expect(src).toContain("RedesignPageLoading");
      expect(src).not.toMatch(/Suspense fallback=\{null\}/);
    }
  });

  it("exposes simplified product and workspace navigation for core journeys", () => {
    const nav = read("components/redesign/RedesignNav.tsx");
    const surface = read("lib/design/publicSurface.ts");
    expect(nav).toContain("publicNavMenusForPath");
    expect(surface).toContain('label: "Check a proof"');
    expect(surface).toContain('href: "/verify"');
    expect(surface).toContain('label: "Token Check"');
    expect(surface).toContain('label: "Account"');
    expect(surface).toContain('label: "Workspace"');
    expect(surface).not.toContain('label: "Public demo"');
    expect(surface).not.toContain('label: "More"');
    expect(nav).toContain("aria-expanded={open}");
    expect(nav).toContain('id="rd-nav-mobile-drawer"');
  });
});

describe("HomeLiveStats recovery", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
  });

  it("shows factual error copy and retries the metrics request", async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ metrics: { zklogin_wallets: 12 } }),
      } as Response);

    render(React.createElement(HomeLiveStats));

    expect(await screen.findByText(METRICS_ERROR)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/metrics/public");
  });
});

describe("AbraxasBootScreen accessibility and persistence", () => {
  it("dismisses via skip intro and persists for the session", () => {
    const onReady = vi.fn();
    render(React.createElement(AbraxasBootScreen, { onReady }));

    expect(screen.getByRole("button", { name: "Enter Abraxas" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip intro" }));

    expect(sessionStorage.getItem(BOOT_DISMISSED_SESSION_KEY)).toBe("1");
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith(true);
  });

  it("does not render when the session dismiss flag is already set", () => {
    sessionStorage.setItem(BOOT_DISMISSED_SESSION_KEY, "1");
    const onReady = vi.fn();
    render(React.createElement(AbraxasBootScreen, { onReady }));

    expect(screen.queryByRole("button", { name: "Enter Abraxas" })).not.toBeInTheDocument();
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith(true);
  });
});

describe("RedesignNav mobile discoverability", () => {
  it("shows primary menu destinations in the mobile drawer", () => {
    render(React.createElement(RedesignNav));

    fireEvent.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.getByRole("button", { name: "Open navigation menu" })).toHaveAttribute("aria-expanded", "true");

    // Simplified Product + Workspace menus; secondary paths stay out of the primary header.
    expect(screen.queryByRole("link", { name: "Overview" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Public demo" })).toBeNull();
    expect(screen.queryByRole("link", { name: "For businesses" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Documentation" })).toBeNull();
    expect(screen.getByRole("link", { name: "Passport" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Token Check" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Applications" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Check a proof" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Launchpad" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Account" })).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Get started" })
      ?? screen.queryByRole("button", { name: "Get started" }),
    ).toBeTruthy();
  });
});

