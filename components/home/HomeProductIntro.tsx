import Link from "next/link";
import { AbraxasLogo } from "@/components/brand/AbraxasLogo";
import { Btn } from "@/components/redesign/ui";
import { BUILD_WITH_ABRAXAS_SECTION_ID, EXPERIENCE_ABRAXAS_SECTION_ID } from "@/lib/home/experienceAbraxasCopy";

const setup = "#" + BUILD_WITH_ABRAXAS_SECTION_ID;

const steps = [
  { title: "Set up", description: "Connect a wallet to see your records and choose what to share.", href: "/passport", action: "Open Passport" },
  { title: "Approve", description: "Choose who can act for your organization and manage their access.", href: "/account/organizations", action: "Manage team access" },
  { title: "Prove", description: "Check who approved an action and whether the proof still holds.", href: "/verify", action: "Verify a proof" },
] as const;

function ProductCard({
  title,
  description,
  href,
  action,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
}) {
  return (
    <li className="abx-home-product-card">
      <h3 className="abx-home-product-card__title">{title}</h3>
      <p className="abx-home-product-card__body">{description}</p>
      <Link href={href} className="abx-brand-text-link abx-home-product-card__action">
        {action}
      </Link>
    </li>
  );
}

export function HomeProductIntro() {
  return (
    <>
      <header className="abx-home-hero">
        <div className="abx-home-hero__emblem">
          <AbraxasLogo variant="emblem" emblemSize={148} href="" emblemOnly />
        </div>
        <h1 className="abx-home-hero__title">Every important action deserves proof.</h1>
        <p className="abx-home-hero__lead">
          Abraxas helps people and organizations approve digital actions, keep proof of those decisions, and let others verify them independently.
        </p>
        <div className="abx-home-hero__cta">
          <Btn href={setup}>Get started</Btn>
        </div>
        <p className="abx-home-hero__signin">
          Already have an account?{" "}
          <Link href="/account" className="abx-brand-text-link">
            Sign in
          </Link>
        </p>
      </header>

      <section id={EXPERIENCE_ABRAXAS_SECTION_ID} aria-labelledby="what-is-abraxas" className="abx-home-section">
        <h2 id="what-is-abraxas" className="abx-home-section__title">
          What is Abraxas?
        </h2>
        <ol className="abx-home-product-grid">
          {steps.map((stage) => (
            <ProductCard
              key={stage.title}
              title={stage.title}
              description={stage.description}
              href={stage.href}
              action={stage.action}
            />
          ))}
        </ol>
        <p className="abx-home-section__aside">
          Looking up a Solana token?{" "}
          <Link href="/token-trust-check" className="abx-brand-text-link">Check a token</Link>
        </p>
      </section>

    </>
  );
}
