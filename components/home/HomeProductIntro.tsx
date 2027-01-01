import Link from "next/link";
import { AbraxasLogo } from "@/components/brand/AbraxasLogo";
import { Btn } from "@/components/redesign/ui";
import { ContentCard } from "@/components/redesign/RedesignContent";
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
];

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
];

export function HomeProductIntro() {
  return (
    <>
      <header
        style={{
          paddingBlock: "clamp(2.75rem, 10vw, 7.5rem)",
          maxWidth: 820,
          marginInline: "auto",
          textAlign: "center",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            marginBottom: "clamp(1.25rem, 4vw, 2rem)",
          }}
        >
          <AbraxasLogo variant="lockup" emblemSize={96} href={undefined} />
        </div>
        <p
          style={{
            margin: "0 0 0.85rem",
            color: "var(--accent, #c6b4ff)",
            fontSize: "0.78rem",
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
          }}
        >
          Abraxas
        </p>
        <h1
          style={{
            fontSize: "clamp(2.2rem, 7vw, 4.5rem)",
            lineHeight: 1.04,
            margin: "0 0 1.1rem",
            textWrap: "balance",
          }}
        >
          Every important action deserves proof.
        </h1>
        <p
          style={{
            fontSize: "clamp(1.05rem, 2.2vw, 1.3rem)",
            color: "var(--text-secondary)",
            lineHeight: 1.65,
            maxWidth: 640,
            marginInline: "auto",
          }}
        >
          Abraxas helps people and organizations approve digital actions, keep proof of those decisions, and let others verify them independently.
        </p>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "0.75rem",
            marginTop: "1.75rem",
            justifyContent: "center",
          }}
        >
          <Btn href={setup}>Get started</Btn>
        </div>
        <p
          style={{
            marginTop: "1rem",
            fontSize: "0.92rem",
            color: "var(--text-muted)",
          }}
        >
          Already have an account?{" "}
          <Link href="/account/applications" style={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}>
            Sign in
          </Link>
        </p>
      </header>

      <section id="experience-abraxas" aria-labelledby="what-is-abraxas" style={{ marginBottom: "clamp(2rem, 6vw, 3.5rem)" }}>
        <h2 id="what-is-abraxas" style={{ textAlign: "center", marginBottom: "0.75rem" }}>
          What is Abraxas?
        </h2>
        <p style={{ textAlign: "center", maxWidth: 640, marginInline: "auto", color: "var(--text-secondary)", lineHeight: 1.65 }}>
          People decide what to share. Teams decide who can approve. Developers and institutions give others a record they can check for themselves.
        </p>
        <ol
          style={{
            listStyle: "none",
            padding: 0,
            margin: "1.25rem 0 0",
            display: "grid",
            gap: "0.85rem",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 15rem), 1fr))",
          }}
        >
          {stages.map((stage) => (
            <li key={stage.title} id={stage.title === "Prove" ? EXPERIENCE_ABRAXAS_VERIFY_ANCHOR : undefined} style={{ minWidth: 0 }}>
              <ContentCard title={stage.title}>
                <p>{stage.description}</p>
                <Link href={stage.href} style={{ display: "inline-flex", minHeight: 44, alignItems: "center" }}>
                  {stage.action}
                </Link>
              </ContentCard>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="customer-tools-heading" style={{ marginBottom: "clamp(1.5rem, 5vw, 2.75rem)" }}>
        <h2 id="customer-tools-heading" style={{ textAlign: "center", marginBottom: "0.75rem" }}>
          Tools in the same product
        </h2>
        <p style={{ textAlign: "center", maxWidth: 640, marginInline: "auto", color: "var(--text-secondary)", lineHeight: 1.65 }}>
          Passport, Token Check, and independent proof checking stay available beside your workspace.
        </p>
        <ul
          style={{
            listStyle: "none",
            padding: 0,
            margin: "1.25rem 0 0",
            display: "grid",
            gap: "0.85rem",
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 15rem), 1fr))",
          }}
        >
          {tools.map((tool) => (
            <li key={tool.title} style={{ minWidth: 0 }}>
              <ContentCard title={tool.title}>
                <p>{tool.description}</p>
                <Link href={tool.href} style={{ display: "inline-flex", minHeight: 44, alignItems: "center" }}>
                  {tool.action}
                </Link>
              </ContentCard>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
