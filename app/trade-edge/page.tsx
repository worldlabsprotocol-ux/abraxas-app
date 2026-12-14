import { RedesignPage } from "@/components/redesign/RedesignPage";
import { isTokenTrustCheckEnabled } from "@/lib/tokenTrustCheck/config";
import TradeEdgeClient from "./TradeEdgeClient";

export const dynamic = "force-dynamic";

export default function TradeEdgePage() {
  return <RedesignPage accent="developer" maxWidth={880}>
    <TradeEdgeClient assessmentsEnabled={process.env.VERCEL_ENV === "preview" && isTokenTrustCheckEnabled()} />
  </RedesignPage>;
}
