"use client";
// FILE: components/redesign/RedesignNav.tsx
// Primary public header — Product · Workspace menus · connect · language. In-product journey uses CustomerJourneyNav.

import Link from "next/link";
import styles from "./RedesignNav.module.css";
import { AbraxasLogo } from "@/components/brand/AbraxasLogo";
import { LanguageSelector } from "@/components/LanguageSelector";
import { PublicNavConnectButton } from "@/components/nav/PublicNavConnectButton";
import { PublicNavSectionMenu } from "@/components/nav/PublicNavSectionMenu";
import { AbraxasGuideNavButton } from "@/components/product/AbraxasGuideDialog";
import { usePathname } from "next/navigation";
import {
  PUBLIC_FONT_SANS,
  publicNavMenusForPath,
} from "@/lib/design/publicSurface";
import { useState, type CSSProperties } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";

const FONT = PUBLIC_FONT_SANS;

export function RedesignNav({ hidePrimaryAction = false }: { showHomeStartBuilding?: boolean; hidePrimaryAction?: boolean }) {
  const reduce = useReducedMotion();
  const pathname = usePathname();
  const navMenus = publicNavMenusForPath(pathname);
  const [open, setOpen] = useState(false);

  return (
    <nav
      className={`rd-nav-root ${styles.root}`}
      style={{
        position: "sticky",
        top: 0,
        zIndex: 200,
        background: "var(--nav-bg-solid)",
        borderBottom: "1px solid var(--border)",
        display: "flex",
        alignItems: "center",
        padding: "0 clamp(0.9rem, 2.5vw, 1.9rem)",
        height: "clamp(52px, 7vw, 60px)",
        gap: "0.85rem",
      }}
    >
      <AbraxasLogo variant="lockup" emblemSize={32} href="/" className={styles.brand} />

      <div className="rd-nav-menus-desktop" aria-label="Site sections">
        {navMenus.map((menu) => (
          <PublicNavSectionMenu key={menu.id} menu={menu} />
        ))}
      </div>

      <div className="rd-nav-spacer" style={{ flex: 1 }} />

      <div className="rd-nav-right rd-nav-actions" style={{ display: "none" }}>
        <AbraxasGuideNavButton />
        <LanguageSelector />
        {!hidePrimaryAction && <PublicNavConnectButton headerPrimary />}
      </div>

      <div className="rd-nav-mobile rd-nav-actions" style={{ display: "flex", marginLeft: "auto" }}>
        {!hidePrimaryAction && <AbraxasGuideNavButton />}
        <LanguageSelector compact />
        {!hidePrimaryAction && <PublicNavConnectButton headerPrimary compact />}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label="Open navigation menu"
          aria-expanded={open}
          aria-controls="rd-nav-mobile-drawer"
          className={styles.menuToggle}
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            border: "1px solid var(--border)",
            background: "var(--surface-raised)",
            color: "var(--text-primary)",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "column",
            gap: 4,
          }}
        >
          <span style={{ width: 16, height: 2, background: "currentColor", borderRadius: 2 }} />
          <span style={{ width: 16, height: 2, background: "currentColor", borderRadius: 2 }} />
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            id="rd-nav-mobile-drawer"
            initial={reduce ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            style={{
              position: "absolute",
              top: "100%",
              left: 0,
              right: 0,
              background: "var(--nav-bg-solid)",
              borderBottom: "1px solid var(--border)",
              padding: "0.75rem clamp(0.9rem,2.5vw,1.9rem) 1.1rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.35rem",
            }}
          >
            <div className={styles.drawerGuide}>
              <AbraxasGuideNavButton />
            </div>
            {navMenus.map((menu) => (
              <div key={menu.id}>
                <p style={mobileSectionLabel}>{menu.label}</p>
                {menu.links.map((link) => (
                  <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined} onClick={() => setOpen(false)} style={pathname === link.href ? { ...mobileSubLink, color: "var(--text-primary)", background: "var(--surface-raised)" } : mobileSubLink}>
                    {link.label}
                  </Link>
                ))}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

    </nav>
  );
}

const mobileSectionLabel: CSSProperties = {
  margin: "0.45rem 0 0.15rem",
  fontFamily: FONT,
  fontSize: "0.68rem",
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  color: "var(--text-muted)",
};

const mobileSubLink: CSSProperties = {
  padding: "0.55rem 0.5rem",
  borderRadius: 10,
  textDecoration: "none",
  fontFamily: FONT,
  fontSize: "0.88rem",
  fontWeight: 500,
  color: "var(--text-secondary)",
};
