"use client";
// FILE: components/home/HomeExperienceAbraxas.tsx

import Link from "next/link";
import {
  EXPERIENCE_ABRAXAS_ACTIONS,
  EXPERIENCE_ABRAXAS_EYEBROW,
  EXPERIENCE_ABRAXAS_HEADLINE,
  EXPERIENCE_ABRAXAS_LEAD,
  EXPERIENCE_ABRAXAS_SECTION_ID,
  EXPERIENCE_VERIFY_SUMMARY_HEADING,
} from "@/lib/home/experienceAbraxasCopy";
import { PortableIndependentVerifyPanel } from "@/components/verify/PortableIndependentVerifyPanel";
import styles from "./HomeExperienceAbraxas.module.css";

export function HomeExperienceAbraxas() {
  return (
    <section
      id={EXPERIENCE_ABRAXAS_SECTION_ID}
      className={styles.section}
      aria-labelledby="experience-abraxas-heading"
    >
      <header className={styles.header}>
        <p className={styles.eyebrow}>{EXPERIENCE_ABRAXAS_EYEBROW}</p>
        <h2 id="experience-abraxas-heading" className={styles.title}>
          {EXPERIENCE_ABRAXAS_HEADLINE}
        </h2>
        <p className={styles.lead}>{EXPERIENCE_ABRAXAS_LEAD}</p>
      </header>

      <div className={styles.cards}>
        {EXPERIENCE_ABRAXAS_ACTIONS.map((action) => (
          <article key={action.id} className={styles.card} aria-labelledby={`exp-action-${action.id}`}>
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
            <Link className={styles.cardLink} href={action.href}>
              {action.cta}
            </Link>
          </article>
        ))}
      </div>

      <div
        id={`${EXPERIENCE_ABRAXAS_SECTION_ID}-verify`}
        className={styles.verifyPanel}
        aria-labelledby="experience-verify-heading"
      >
        <h3 id="experience-verify-heading" className={styles.verifyHeading}>
          {EXPERIENCE_VERIFY_SUMMARY_HEADING}
        </h3>
        <PortableIndependentVerifyPanel />
      </div>
    </section>
  );
}