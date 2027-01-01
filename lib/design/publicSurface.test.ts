// FILE: lib/design/publicSurface.test.ts

import { readFileSync } from "fs";
import { resolve } from "path";
import { describe, expect, it } from "vitest";
import {
  PUBLIC_NAV_LINKS,
  PUBLIC_NAV_MENUS,
  PUBLIC_NAV_START_BUILDING,
  publicNavMenusForPath,
} from "./publicSurface";

const ROOT = resolve(__dirname, "../..");

describe("public surface tokens", () => {
  it("exposes customer journey destinations in top navigation menus", () => {
    const labels = PUBLIC_NAV_MENUS.flatMap((g) => g.links.map((l) => l.label));
    expect(labels).toContain("Passport");
    expect(labels).toContain("Token Check");
    expect(labels).toContain("Applications");
    expect(labels).toContain("Check a proof");
    expect(labels).toContain("Launchpad");
    expect(PUBLIC_NAV_MENUS.map((g) => g.label)).toEqual(["Product", "Workspace"]);
    expect(PUBLIC_NAV_START_BUILDING.href).toBe("/#build-with-abraxas");
    expect(PUBLIC_NAV_START_BUILDING.label).toMatch(/Get started/i);
    const hrefs = PUBLIC_NAV_LINKS.map((link) => link.href);
    expect(hrefs).toContain("/passport");
    expect(hrefs).toContain("/token-trust-check");
    expect(hrefs).not.toContain("/judge-demo");
  });

  it("keeps Product on customer journey pages and omits Workspace (CustomerJourneyNav owns that path)", () => {
    const menusOnAccount = publicNavMenusForPath("/account");
    expect(menusOnAccount.map((g) => g.id)).toEqual(["product"]);
    expect(menusOnAccount[0]?.links.some((link) => link.href === "/token-trust-check")).toBe(true);

    const menusOnHome = publicNavMenusForPath("/");
    expect(menusOnHome.map((g) => g.id)).toEqual(["product", "developers"]);
    expect(menusOnHome.find((g) => g.id === "product")?.links.some((link) => link.href === "/")).toBe(false);
  });

  it("mounts Solana WalletProvider once at the application root", () => {
    const providers = readFileSync(resolve(ROOT, "components/providers/AppProviders.tsx"), "utf8");
    expect(providers).toContain("WalletContextProvider");
    const layout = readFileSync(resolve(ROOT, "app/layout.tsx"), "utf8");
    expect(layout).toContain("AppProviders");
  });

  it("uses consolidated primary header controls in RedesignNav", () => {
    const nav = readFileSync(resolve(ROOT, "components/redesign/RedesignNav.tsx"), "utf8");
    expect(nav).toContain("PublicNavConnectButton");
    expect(nav).not.toContain("PublicNavPrimaryActionLink");
    expect(nav).not.toContain("PublicNavLaunchAppLink");
    expect(nav).toContain("PublicNavSectionMenu");
    expect(nav).toContain("publicNavMenusForPath");
    expect(nav).toContain("LanguageSelector");
    expect(nav).not.toContain("NavSignInButton");
    expect(nav).not.toContain("PublicNavWalletButton");
    expect(nav).not.toContain("PublicNavExploreLink");
    expect(nav).not.toContain("rd-nav-links");
  });
});
