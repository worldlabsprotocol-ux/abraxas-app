// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartnerSovereignTrustExecutionPanel } from "./PartnerSovereignTrustExecutionPanel";

vi.mock("@/components/developers/BuilderPortableReceiptExportPanel", () => ({
  BuilderPortableReceiptExportPanel: ({ receiptId }: { receiptId: string }) => <div data-testid="portable-export">{receiptId}</div>,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("restores the exact committed receipt for the scoped challenge after a fresh mount", async () => {
  window.history.replaceState(null, "", "/developers/launchpad?app=app-a&view=test&trust_app=app-a&trust_challenge=challenge-a");
  const request = vi.fn(async () => Response.json({
    ok: true,
    journey: {
      phase: "executed",
      challenge_id: "challenge-a",
      receipt_id: "issuer-receipt-a",
      holder_url: "/partner/verify",
    },
  }));
  vi.stubGlobal("fetch", request);
  render(<PartnerSovereignTrustExecutionPanel applicationId="app-a" />);
  expect((await screen.findByTestId("portable-export")).textContent).toBe("issuer-receipt-a");
  expect(request).toHaveBeenCalledWith(
    "/api/launchpad/applications/app-a/sovereign-trust-execution?challenge_id=challenge-a",
    { credentials: "include", cache: "no-store" },
  );
});

it("does not use a challenge link saved for another application", () => {
  window.history.replaceState(null, "", "/developers/launchpad?app=app-b&trust_app=app-a&trust_challenge=challenge-a");
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  render(<PartnerSovereignTrustExecutionPanel applicationId="app-b" />);
  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByTestId("portable-export")).toBeNull();
});
