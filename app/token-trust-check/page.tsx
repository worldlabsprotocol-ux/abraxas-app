import { RedesignPage } from "@/components/redesign/RedesignPage";
import { isTokenTrustCheckEnabled } from "@/lib/tokenTrustCheck/config";
import TradeEdgeClient from "../trade-edge/TradeEdgeClient";

export const dynamic = "force-dynamic";

export default function TokenTrustCheckPage() {
  return (
    <RedesignPage accent="developer" maxWidth={880}>
      <TradeEdgeClient assessmentsEnabled={isTokenTrustCheckEnabled()} />
    </RedesignPage>
  );
}
