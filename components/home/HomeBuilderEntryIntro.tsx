"use client";
// FILE: components/home/HomeBuilderEntryIntro.tsx

import {
  HOMEPAGE_BUILDER_EYEBROW,
  HOMEPAGE_BUILDER_LEAD,
  HOMEPAGE_BUILDER_STEPS,
  HOMEPAGE_BUILDER_TAGLINE,
} from "@/lib/home/homepageBuilderEntryCopy";

export function HomeBuilderEntryIntro() {
  return (
    <header className="abx-home-builder-entry-intro">
      <p className="abx-home-builder-entry-intro__eyebrow">{HOMEPAGE_BUILDER_EYEBROW}</p>
      <h2 className="abx-home-builder-entry-intro__title">{HOMEPAGE_BUILDER_TAGLINE}</h2>
      <p className="abx-home-builder-entry-intro__lead">{HOMEPAGE_BUILDER_LEAD}</p>
      <ol className="abx-home-builder-entry-intro__steps" aria-label="Get started">
        {HOMEPAGE_BUILDER_STEPS.map((step, index) => (
          <li key={step.id}>
            <span className="abx-home-builder-entry-intro__step-index" aria-hidden>
              {index + 1}
            </span>
            <div>
              <strong>{step.title}</strong>
              <p>{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </header>
  );
}