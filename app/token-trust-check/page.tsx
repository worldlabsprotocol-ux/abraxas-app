import { RedesignPage } from "@/components/redesign/RedesignPage";
import { Btn } from "@/components/redesign/ui";
import { ContentCard, PageHeader } from "@/components/redesign/RedesignContent";
import { isTokenTrustCheckEnabled } from "@/lib/tokenTrustCheck/config";
import TokenTrustCheckClient from "./TokenTrustCheckClient";

export const dynamic = "force-dynamic";

export default function TokenTrustCheckPage() {
  if (isTokenTrustCheckEnabled()) return <TokenTrustCheckClient />;

  return (
    <RedesignPage accent="developer" maxWidth={880}>
      <PageHeader title="Token Trust Check" subtitle="Fresh token assessments are unavailable in this environment." />
      <ContentCard title="Verify saved token evidence">
        <p>Open a saved Trade Edge comparison to see what changed between finalized checks and verify both snapshots in your browser.</p>
        <Btn href="/trade-edge">Open Trade Edge</Btn>
      </ContentCard>
    </RedesignPage>
  );
}
