import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader } from "@/components/redesign/RedesignContent";
import { isTokenTrustCheckEnabled } from "@/lib/tokenTrustCheck/config";
import TokenTrustCheckClient from "./TokenTrustCheckClient";

export const dynamic = "force-dynamic";

export default function TokenTrustCheckPage() {
  if (isTokenTrustCheckEnabled()) return <TokenTrustCheckClient />;

  return (
    <RedesignPage accent="developer" maxWidth={880}>
      <PageHeader title="Token Trust Check" subtitle="Token assessments are unavailable in this environment." />
    </RedesignPage>
  );
}
