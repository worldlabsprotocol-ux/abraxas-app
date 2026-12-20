"use client";
// FILE: components/home/HomeBuilderEntryIntro.tsx

import Link from "next/link";
import {
  HOMEPAGE_BUILDER_EYEBROW,
  HOMEPAGE_BUILDER_EXECUTION_PAUSED,
  HOMEPAGE_BUILDER_LEAD,
  HOMEPAGE_BUILDER_START_SANDBOX,
  HOMEPAGE_BUILDER_STEPS,
  HOMEPAGE_BUILDER_TAGLINE,
} from "@/lib/home/homepageBuilderEntryCopy";
import { BUILD_WITH_ABRAXAS_SECTION_ID } from "@/lib/home/experienceAbraxasCopy";
import { activateHomepageStartBuilding } from "@/lib/home/homepageStartBuilding";
import { useSandboxExecutionReady } from "@/lib/home/useSandboxExecutionReady";
import styles from "./HomeBuilderEntryIntro.module.css";

export function HomeBuilderEntryIntro() {
  const { loading, ready } = useSandboxExecutionReady();
  const executionPaused = !loading && !ready;

  return (
    <header className={`abx-home-builder-entry-intro ${styles.intro}`}>
      <p className={styles.eyebrow}>{HOMEPAGE_BUILDER_EYEBROW}</p>
      <h2 className={styles.title}>{HOMEPAGE_BUILDER_TAGLINE}</h2>
      <p className={styles.lead}>{HOMEPAGE_BUILDER_LEAD}</p>
      <ol className={styles.steps} aria-label="Sandbox quick start">
        {HOMEPAGE_BUILDER_STEPS.map((step, index) => (
          <li key={step.id} className={styles.step}>
            <span className={styles.stepIndex} aria-hidden>
              {index + 1}
            </span>
            <div>
              <strong className={styles.stepTitle}>{step.title}</strong>
              <p className={styles.stepDetail}>{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
      {executionPaused ? (
        <p className={styles.paused} role="status">
          {HOMEPAGE_BUILDER_EXECUTION_PAUSED}
        </p>
      ) : null}
      <Link
        className={styles.primaryCta}
        href={`#${BUILD_WITH_ABRAXAS_SECTION_ID}`}
        aria-disabled={executionPaused || loading || undefined}
        tabIndex={executionPaused ? -1 : undefined}
        onClick={(event) => {
          if (executionPaused || loading) {
            event.preventDefault();
            return;
          }
          activateHomepageStartBuilding();
        }}
      >
        {HOMEPAGE_BUILDER_START_SANDBOX}
      </Link>
    </header>
  );
}