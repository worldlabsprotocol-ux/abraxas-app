import { RedesignPage } from "@/components/redesign/RedesignPage";
import { PageHeader } from "@/components/redesign/RedesignContent";
import { isTokenTrustCheckEnabled } from "@/lib/tokenTrustCheck/config";
import SeekerTokenTrustClient from "./SeekerTokenTrustClient";

export const dynamic = "force-dynamic";

/** Seeker Mobile track entry — distinct from `/token-trust-check` consumer journey. */
export default function SeekerTokenTrustPage() {
  if (isTokenTrustCheckEnabled()) return <SeekerTokenTrustClient />;

  return (
    <RedesignPage accent="developer" maxWidth={880}>
      <PageHeader
        title="Seeker Token Trust"
        subtitle="Wallet-signed assessment journey is unavailable in this environment."
      />
    </RedesignPage>
  );
}
