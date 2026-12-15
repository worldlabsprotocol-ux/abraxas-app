"use client";
// FILE: components/redesign/RedesignHome.tsx
// Value-first homepage — Token Check · Passport cue · optional builder · evidence.

import Link from "next/link";
import styles from "./RedesignHome.module.css";
import type { CSSProperties, ReactNode } from "react";
import { HomeUnifiedProductEntry } from "@/components/home/HomeUnifiedProductEntry";
import { HomeProtocolSignalMarquee } from "@/components/home/HomeProtocolSignalMarquee";
import { PublicTokenCheckPanel } from "@/components/tokenTrustCheck/PublicTokenCheckPanel";
import { ABX_SPACING, abxAccentCssVars } from "@/lib/design/abraxasDesignSystem";
import { ABX_V2_SHELL_CLASS } from "@/lib/design/institutionalV2Tokens";
import { abxMotionCssVars } from "@/lib/design/abraxasMotion";
import { RedesignNav } from "./RedesignNav";
import { RedesignFooter } from "./RedesignFooter";

const SHELL: CSSProperties = {
  maxWidth: 1320,
  margin: "0 auto",
  padding: `0 ${ABX_SPACING.pagePadding}`,
  width: "100%",
  boxSizing: "border-box",
};

function HomeContent({ hero }: { hero: ReactNode }) {
  return (
    <main className="abx-institutional-home abx-v2-home abx-premium-home" style={{ position: "relative", zIndex: 1, paddingBottom: "3.5rem" }}>
      {hero}

      <div
        className="abx-premium-home__spine abx-premium-home__spine--shell abx-premium-home__spine--unified abx-premium-home__spine--sandbox-first"
        style={SHELL}
      >
        <section aria-labelledby="trade-edge-discovery" className={styles.discovery}>
          <PublicTokenCheckPanel headingLevel="h2" showPassportCue={false} />
        </section>

        <section className={styles.passportCue} aria-labelledby="passport-cue-heading">
          <div>
            <p className={styles.passportEyebrow}>Your Passport</p>
            <h2 id="passport-cue-heading">Connect when you need wallet-specific features.</h2>
            <p>Public token checks stay permissionless. Wallet connection, authentication, and consent remain separate steps.</p>
          </div>
          <Link href="/passport" className={styles.passportLink}>
            Open Passport <span aria-hidden="true">↗</span>
          </Link>
        </section>

        <HomeUnifiedProductEntry />
      </div>
      <HomeProtocolSignalMarquee />

    </main>
  );
}

export function RedesignHome({ hero }: { hero: ReactNode }) {
  return (
    <div
      data-theme="dark"
      data-motion-tier="cinematic"
      className={`abx-institutional-shell abx-command-center abx-v2-shell ${ABX_V2_SHELL_CLASS}`}
      style={{ ...abxMotionCssVars(), ...abxAccentCssVars("neutral") }}
    >
      <RedesignNav showHomeStartBuilding />
      <HomeContent hero={hero} />
      <RedesignFooter />
    </div>
  );
}
