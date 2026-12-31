import Link from "next/link";
import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader, ContentCard } from "@/components/redesign/RedesignContent";
import { INVESTOR_PROOF_MAP, INVESTOR_PROOF_STATUS_LABEL } from "@/lib/investorProofMap";

const plannedCapabilities = [
  {
    title: "Compliance attestations",
    description: "Verify who issued an identity or compliance assertion, what it covers, and whether it is still current.",
  },
  {
    title: "Custody authority",
    description: "Check a signer’s delegated authority for a specific action and whether that delegation has been revoked.",
  },
  {
    title: "Settlement evidence",
    description: "Verify the source and reported finality of payment or settlement evidence.",
  },
  {
    title: "Fraud and risk evidence",
    description: "Check the provenance, freshness, and replay status of evidence used in a risk decision.",
  },
] as const;

export default function InstitutionalPage() {
  return (
    <RedesignPage accent="neutral" maxWidth={900}>
      <PageHeader
        eyebrow="Institutional diligence"
        title="Private eligibility, with the evidence visible"
        subtitle="Inspect the sandbox flow, the verifier code, and the remaining deployment gates. A code artifact or Vercel build does not imply a live chain integration."
      />

      <div style={{ display: "grid", gap: "1rem" }}>
        {INVESTOR_PROOF_MAP.map((proof) => (
          <ContentCard key={proof.id} title={proof.title}>
            <p style={{ fontWeight: 700, color: "var(--text-primary)" }}>
              {INVESTOR_PROOF_STATUS_LABEL[proof.status]}
            </p>
            <p style={{ color: "var(--text-secondary)", lineHeight: 1.7 }}>{proof.detail}</p>
            <p style={{ color: "var(--text-secondary)", lineHeight: 1.7 }}>
              <strong>Next proof:</strong> {proof.nextGate}
            </p>
            <Link href={proof.evidenceHref} style={{ color: "#10B981", fontWeight: 700 }}>
              Inspect evidence →
            </Link>
          </ContentCard>
        ))}
      </div>

      <ContentCard title="Boundary for a protocol partner">
        <p style={{ color: "var(--text-secondary)", lineHeight: 1.7 }}>
          Abraxas returns a narrow, audience-bound eligibility result after holder consent. The partner verifies the current public receipt and owns wallet governance, AML/KYT, transactions, and execution. The sandbox institutional result is not live KYB or a Utila integration.
        </p>
        <Link href="/docs/eligibility-presentation-protocol" style={{ color: "#10B981", fontWeight: 700 }}>
          Read the presentation protocol →
        </Link>
      </ContentCard>

      <section aria-labelledby="institutional-capabilities-heading">
        <h2 id="institutional-capabilities-heading">Institutional capabilities</h2>
        <ul style={{
          listStyle: "none",
          padding: 0,
          display: "grid",
          gap: "0.75rem",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 17rem), 1fr))",
        }}>
          {plannedCapabilities.map(({ title, description }) => (
            <li key={title}>
              <ContentCard title={title}>
                <span style={{ color: "var(--text-secondary)", fontSize: "0.8rem" }}>
                  {INVESTOR_PROOF_STATUS_LABEL.planned}
                </span>
                <p style={{ color: "var(--text-secondary)", lineHeight: 1.6 }}>{description}</p>
              </ContentCard>
            </li>
          ))}
        </ul>
      </section>
    </RedesignPage>
  );
}
