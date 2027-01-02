"use client";
// FILE: components/home/HomeBuilderEntryIntro.tsx

import {
  HOMEPAGE_BUILDER_EXECUTION_PAUSED,
  HOMEPAGE_BUILDER_LEAD,
  HOMEPAGE_BUILDER_TAGLINE,
} from "@/lib/home/homepageBuilderEntryCopy";
import styles from "./HomeBuilderEntryIntro.module.css";

export function HomeBuilderEntryIntro({ loading, ready }: { loading: boolean; ready: boolean }) {
  const executionPaused = !loading && !ready;

  return (
    <header className={`abx-home-builder-entry-intro ${styles.intro}`}>
      <h2 className={styles.title}>{HOMEPAGE_BUILDER_TAGLINE}</h2>
      <p className={styles.lead}>{HOMEPAGE_BUILDER_LEAD}</p>
      {executionPaused ? (
        <p className={styles.paused} role="status">
          {HOMEPAGE_BUILDER_EXECUTION_PAUSED}
        </p>
      ) : null}
    </header>
  );
}