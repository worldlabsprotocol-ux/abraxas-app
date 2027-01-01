import Link from "next/link";
import { Btn } from "@/components/redesign/ui";
import { ContentCard } from "@/components/redesign/RedesignContent";
import { BUILD_WITH_ABRAXAS_SECTION_ID, EXPERIENCE_ABRAXAS_VERIFY_ANCHOR } from "@/lib/home/experienceAbraxasCopy";

const setup = "#" + BUILD_WITH_ABRAXAS_SECTION_ID;
const stages = [
  { title: "Set up", description: "Connect your account and set up a workspace for yourself or your team.", href: setup, action: "Set up a workspace" },
  { title: "Approve", description: "Choose who can act. For example, a team can let an operator request a check while its owner manages access.", href: "/account/applications?return_to=organizations", action: "Sign in, then manage team access" },
  { title: "Prove", description: "Keep a signed record of what happened and share it so someone else can check it.", href: "/verify", action: "Check a proof" },
];

export function HomeProductIntro() {
  return (
    <>
      <header style={{ paddingBlock: "clamp(2.5rem, 9vw, 7rem)", maxWidth: 760 }}>
        <h1 style={{ fontSize: "clamp(2.15rem, 7vw, 4.4rem)", lineHeight: 1.04, margin: "0 0 1rem", textWrap: "balance" }}>
          Every important action deserves proof.
        </h1>
        <p style={{ fontSize: "clamp(1rem, 2vw, 1.25rem)", color: "var(--text-secondary)", lineHeight: 1.6, maxWidth: 650 }}>
          Abraxas helps people and organizations securely approve digital actions, keep proof of those decisions, and let others verify them independently.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", marginTop: "1.5rem" }}>
          <Btn href={setup}>Get started</Btn>
          <Btn href="/verify" variant="secondary">Verify a proof</Btn>
        </div>
      </header>
      <section id="experience-abraxas" aria-labelledby="what-is-abraxas">
        <h2 id="what-is-abraxas">What is Abraxas?</h2>
        <p>People can decide what to share, teams can manage who approves actions, and developers and institutions can give others a record they can check.</p>
        <ol style={{ listStyle: "none", padding: 0, display: "grid", gap: "0.75rem", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 15rem), 1fr))" }}>
          {stages.map(stage => (
            <li key={stage.title} id={stage.title === "Prove" ? EXPERIENCE_ABRAXAS_VERIFY_ANCHOR : undefined} style={{ minWidth: 0 }}>
              <ContentCard title={stage.title}>
                <p>{stage.description}</p>
                <Link href={stage.href} style={{ display: "inline-flex", minHeight: 44, alignItems: "center" }}>{stage.action}</Link>
              </ContentCard>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
