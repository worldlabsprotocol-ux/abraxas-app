"use client";
// FILE: components/home/HomeExperienceAbraxas.tsx

import Link from "next/link";
import { StatusBanner } from "@/components/ui/StatusBanner";
import {
  EXPERIENCE_ABRAXAS_ACTIONS,
  EXPERIENCE_ABRAXAS_EYEBROW,
  EXPERIENCE_ABRAXAS_HEADLINE,
  EXPERIENCE_ABRAXAS_LEAD,
  EXPERIENCE_ABRAXAS_MISSION,
  EXPERIENCE_ABRAXAS_PROOF_QUESTIONS,
  EXPERIENCE_ABRAXAS_SECTION_ID,
  EXPERIENCE_ABRAXAS_VERIFY_ANCHOR,
  EXPERIENCE_PRIMARY_VERIFY_CTA,
  EXPERIENCE_SECONDARY_TOKEN_CTA,
  EXPERIENCE_VERIFY_SUMMARY_HEADING,
  SYNTHETIC_BUNDLE_DOWNLOAD_PATH,
  SYNTHETIC_TEACHING_BANNER_BODY,
  SYNTHETIC_TEACHING_BANNER_TITLE,
} from "@/lib/home/experienceAbraxasCopy";
import { PortableIndependentVerifyPanel } from "@/components/verify/PortableIndependentVerifyPanel";
import styles from "./HomeExperienceAbraxas.module.css";

export function HomeExperienceAbraxas({ showMarketingHeader = false }: { showMarketingHeader?: boolean }) {
  const primaryVerify = EXPERIENCE_ABRAXAS_ACTIONS.find((a) => a.id === "verify_receipt");
  const tokenAction = EXPERIENCE_ABRAXAS_ACTIONS.find((a) => a.id === "token_check");

  return (
    <section
      id={EXPERIENCE_ABRAXAS_SECTION_ID}
      className={styles.section}
      aria-labelledby="experience-abraxas-heading"
    >
      {showMarketingHeader ? (
        <header className={styles.header}>
          <p className={styles.eyebrow}>{EXPERIENCE_ABRAXAS_EYEBROW}</p>
          <h2 id="experience-abraxas-heading" className={styles.title}>
            {EXPERIENCE_ABRAXAS_HEADLINE}
          </h2>
          <p className={styles.mission}>{EXPERIENCE_ABRAXAS_MISSION}</p>
          <p className={styles.lead}>{EXPERIENCE_ABRAXAS_LEAD}</p>
          <ul className={styles.proofQuestions} aria-label="What verification answers">
            {EXPERIENCE_ABRAXAS_PROOF_QUESTIONS.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </header>
      ) : (
        <h2 id="experience-abraxas-heading" className={styles.srOnlyHeading}>
          Verify and build
        </h2>
      )}

      <div className={styles.heroActions}>
        {primaryVerify ? (
          <Link className={styles.primaryCta} href={primaryVerify.href}>
            {EXPERIENCE_PRIMARY_VERIFY_CTA}
          </Link>
        ) : null}
        {tokenAction ? (
          <Link className={styles.secondaryCta} href={tokenAction.href}>
            {EXPERIENCE_SECONDARY_TOKEN_CTA}
          </Link>
        ) : null}
      </div>

      <div className={styles.cards}>
        {EXPERIENCE_ABRAXAS_ACTIONS.map((action) => (
          <article
            key={action.id}
            className={
              action.emphasis === "primary"
                ? `${styles.card} ${styles.cardPrimary}`
                : action.emphasis === "secondary"
                  ? `${styles.card} ${styles.cardSecondary}`
                  : styles.card
            }
            aria-labelledby={`exp-action-${action.id}`}
          >
            <span className={styles.cardStep}>Step {action.step}</span>
            <div>
              <div className={styles.cardTitleRow}>
                <h3 id={`exp-action-${action.id}`} className={styles.cardTitle}>
                  {action.title}
                </h3>
                <span className={styles.cardStatus}>{action.status}</span>
              </div>
              <p className={styles.cardBody}>{action.body}</p>
            </div>
            <Link
              className={action.emphasis === "primary" ? styles.cardLinkPrimary : styles.cardLink}
              href={action.href}
            >
              {action.cta}
            </Link>
          </article>
        ))}
      </div>

      <div
        id={EXPERIENCE_ABRAXAS_VERIFY_ANCHOR}
        className={styles.verifyPanel}
        aria-labelledby="experience-verify-heading"
      >
        <h3 id="experience-verify-heading" className={styles.verifyHeading}>
          {EXPERIENCE_VERIFY_SUMMARY_HEADING}
        </h3>
        <StatusBanner tone="info" title={SYNTHETIC_TEACHING_BANNER_TITLE}>
          {SYNTHETIC_TEACHING_BANNER_BODY}{" "}
          <Link href={SYNTHETIC_BUNDLE_DOWNLOAD_PATH} className={styles.bundleDownload}>
            Download labeled teaching bundle
          </Link>
        </StatusBanner>
        <PortableIndependentVerifyPanel />
      </div>
    </section>
  );
}