import Link from "next/link";
import { AbraxasLogo } from "@/components/brand/AbraxasLogo";
import { Btn } from "@/components/redesign/ui";
import { BUILD_WITH_ABRAXAS_SECTION_ID, EXPERIENCE_ABRAXAS_VERIFY_ANCHOR } from "@/lib/home/experienceAbraxasCopy";

const setup = "#" + BUILD_WITH_ABRAXAS_SECTION_ID;

const stages = [
  {
    title: "Set up",
    description: "Create your Abraxas account and open a workspace for yourself or your team.",
    href: setup,
    action: "Set up a workspace",
  },
  {
    title: "Approve",
    description: "Choose who can act. A team can let an operator request a check while an owner manages access.",
    href: "/account/applications?return_to=organizations",
    action: "Manage team access",
  },
  {
    title: "Prove",
    description: "Keep a signed record of what happened, then share it so someone else can check it on their own.",
    href: "/verify",
    action: "Check a proof",
  },
] as const;

const tools = [
  {
    title: "Passport",
    description: "See your verification records and choose what to share.",
    href: "/passport",
    action: "Open Passport",
  },
  {
    title: "Token Check",
    description: "Look up public Solana token evidence without signing in.",
    href: "/token-trust-check",
    action: "Check a token",
  },
  {
    title: "Check a proof",
    description: "Verify a saved Abraxas proof without relying on Abraxas alone.",
    href: "/verify",
    action: "Verify independently",
  },
] as const;

function ProductCard({
  title,
  description,
  href,
  action,
  id,
}: {
  title: string;
  description: string;
  href: string;
  action: string;
  id?: string;
}) {
  return (
    <li id={id} className="abx-home-product-card">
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
          <AbraxasLogo variant="emblem" emblemSize={148} href={undefined} emblemOnly />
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
          <Link href="/account/applications" className="abx-brand-text-link">
            Sign in
          </Link>
        </p>
      </header>

      <section id="experience-abraxas" aria-labelledby="what-is-abraxas" className="abx-home-section">
        <h2 id="what-is-abraxas" className="abx-home-section__title">
          What is Abraxas?
        </h2>
        <p className="abx-home-section__lead">
          People decide what to share. Teams decide who can approve. Developers and institutions give others a record they can check for themselves.
        </p>
        <ol className="abx-home-product-grid">
          {stages.map((stage) => (
            <ProductCard
              key={stage.title}
              title={stage.title}
              description={stage.description}
              href={stage.href}
              action={stage.action}
              id={stage.title === "Prove" ? EXPERIENCE_ABRAXAS_VERIFY_ANCHOR : undefined}
            />
          ))}
        </ol>
      </section>

      <section aria-labelledby="customer-tools-heading" className="abx-home-section">
        <h2 id="customer-tools-heading" className="abx-home-section__title">
          Tools in the same product
        </h2>
        <p className="abx-home-section__lead">
          Passport, Token Check, and independent proof checking stay available beside your workspace.
        </p>
        <ul className="abx-home-product-grid">
          {tools.map((tool) => (
            <ProductCard
              key={tool.title}
              title={tool.title}
              description={tool.description}
              href={tool.href}
              action={tool.action}
            />
          ))}
        </ul>
      </section>
    </>
  );
}
