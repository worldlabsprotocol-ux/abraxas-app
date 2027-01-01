// FILE: components/home/HomeExperienceAbraxas.tsx
import Link from "next/link";
import {
  EXPERIENCE_ABRAXAS_VERIFY_ANCHOR,
  EXPERIENCE_VERIFY_SUMMARY_HEADING,
  SYNTHETIC_BUNDLE_DOWNLOAD_PATH,
  SYNTHETIC_TEACHING_BANNER_BODY,
} from "@/lib/home/experienceAbraxasCopy";
import { PortableIndependentVerifyPanel } from "@/components/verify/PortableIndependentVerifyPanel";

export function HomeExperienceAbraxas() {
  return (
    <section id={EXPERIENCE_ABRAXAS_VERIFY_ANCHOR} className="abx-home-section abx-home-proof-example">
      <h2 className="abx-home-section__title">{EXPERIENCE_VERIFY_SUMMARY_HEADING}</h2>
      <p className="abx-home-section__lead">
        A proof records who approved an action, what they allowed, and when. Checking it can also tell you
        whether the approval has expired or been withdrawn.
      </p>
      <details className="abx-home-proof-example__details">
        <summary>Explore a practice example</summary>
        <p>{SYNTHETIC_TEACHING_BANNER_BODY}</p>
        <p><Link href={SYNTHETIC_BUNDLE_DOWNLOAD_PATH} className="abx-brand-text-link">Download the practice file</Link></p>
        <PortableIndependentVerifyPanel />
      </details>
    </section>
  );
}
