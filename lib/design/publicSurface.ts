// FILE: lib/design/publicSurface.ts
// Shared layout tokens for public marketing, Passport, and developer surfaces.

import { ABRAXAS_FONT_DISPLAY, ABRAXAS_FONT_SANS, ABRAXAS_FONT_MONO } from "@/lib/abraxasTypography";

export const PUBLIC_FONT_SANS = ABRAXAS_FONT_SANS;
export const PUBLIC_FONT_DISPLAY = ABRAXAS_FONT_DISPLAY;
export const PUBLIC_FONT_MONO = ABRAXAS_FONT_MONO;

export const PUBLIC_CONTENT_MAX_WIDTH = 1320;
export const PUBLIC_NARROW_MAX_WIDTH = 720;
export const PUBLIC_PAGE_PADDING = "clamp(1.25rem, 4vw, 2rem)";
export const PUBLIC_SECTION_GAP = "clamp(2rem, 6vw, 3.25rem)";

/** @deprecated Use PUBLIC_NAV_MENUS for header IA; retained for legacy mobile helpers. */
export const PUBLIC_NAV_LINKS = [
  { href: "/", label: "Overview", exact: true },
  { href: "/passport", label: "Passport" },
  { href: "/token-trust-check", label: "Token Check" },
] as const;

export type PublicNavMenuLink = { href: string; label: string };

export type PublicNavMenuGroup = {
  id: "product" | "developers";
  label: string;
  links: readonly PublicNavMenuLink[];
};

/** Top navigation — two menus only; secondary destinations stay in the footer. */
export const PUBLIC_NAV_MENUS: readonly PublicNavMenuGroup[] = [
  {
    id: "product",
    label: "Product",
    links: [
      { href: "/passport", label: "Passport" },
      { href: "/token-trust-check", label: "Token Check" },
      { href: "/verify", label: "Check a proof" },
    ],
  },
  {
    id: "developers",
    label: "Workspace",
    links: [
      { href: "/account", label: "Account" },
      { href: "/account/organizations", label: "Organizations" },
      { href: "/account/applications", label: "Applications" },
      { href: "/developers/launchpad", label: "Launchpad" },
    ],
  },
] as const;

const CUSTOMER_JOURNEY_PATHS = [
  "/account",
  "/passport",
  "/verify",
  "/token-trust-check",
  "/developers/launchpad",
] as const;

/** On customer journey pages, omit the Workspace menu — CustomerJourneyNav is the in-product journey. */
export function publicNavMenusForPath(pathname: string | null): readonly PublicNavMenuGroup[] {
  const path = pathname ?? "";
  const onCustomerJourney = CUSTOMER_JOURNEY_PATHS.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
  if (onCustomerJourney) {
    return PUBLIC_NAV_MENUS.filter((menu) => menu.id === "product");
  }
  return PUBLIC_NAV_MENUS;
}

export const PUBLIC_NAV_START_BUILDING = {
  href: "/#build-with-abraxas",
  label: "Get started",
} as const;

export const PUBLIC_NAV_PRIMARY_CTA = { href: "/#build-with-abraxas", label: "Get started" } as const;
export const PUBLIC_NAV_DOCS_CTA = { href: "/docs", label: "Developer Docs" } as const;

/** Compact Explore menu — secondary destinations. */
export const PUBLIC_NAV_EXPLORE_LINKS = [
  { href: "/verify", label: "Check a proof" },
  { href: "/pricing", label: "Pricing" },
  { href: "/developers/launchpad", label: "Launchpad" },
  { href: "/passport", label: "Passport" },
  { href: "/docs", label: "Docs" },
] as const;

export const PUBLIC_NAV_MAP_LINKS = [
  { href: "/passport", label: "Passport" },
  { href: "/account/organizations", label: "Organizations" },
  { href: "/integrate", label: "For businesses" },
] as const;

export const PUBLIC_SURFACE = {
  cardRadius: 12,
  cardPadding: "1.15rem 1.25rem",
  cardBorder: "1px solid var(--border)",
  cardBackground: "var(--surface-raised)",
  eyebrowSize: "0.72rem",
  bodySize: "0.94rem",
  bodyLineHeight: 1.65,
  mutedColor: "var(--text-muted)",
} as const;
