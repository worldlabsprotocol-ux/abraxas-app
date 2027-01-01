// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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

it("checks a saved request after a lost execution response and never submits it again automatically", async () => {
  const activeJourney = {
    phase: "authorized_pending_execution", challenge_id: "challenge-a", authorization_ref: "approval-a",
  };
  window.history.replaceState(null, "", "/developers/launchpad?app=app-a&trust_app=app-a&trust_challenge=challenge-a");
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true, journey: activeJourney }))
    .mockRejectedValueOnce(new Error("response interrupted"))
    .mockResolvedValueOnce(Response.json({
      ok: true, journey: { ...activeJourney, phase: "executed", receipt_id: "receipt-a", decision_result: "approved" },
    }));
  vi.stubGlobal("fetch", fetchMock);
  render(<PartnerSovereignTrustExecutionPanel applicationId="app-a" />);

  const execute = await screen.findByRole("button", { name: "Execute signed decision" });
  fireEvent.click(execute);
  fireEvent.click(execute);
  const check = await screen.findByRole("button", { name: "Check saved request" });
  expect(screen.queryByRole("button", { name: "Execute signed decision" })).toBeNull();
  fireEvent.click(check);
  expect((await screen.findByTestId("portable-export")).textContent).toBe("receipt-a");
  expect(fetchMock.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(1);
  expect(fetchMock).toHaveBeenNthCalledWith(3,
    "/api/launchpad/applications/app-a/sovereign-trust-execution?challenge_id=challenge-a",
    { credentials: "include", cache: "no-store" },
  );
});

it("keeps a saved request available for retry after a refresh fails", async () => {
  window.history.replaceState(null, "", "/developers/launchpad?app=app-a&trust_app=app-a&trust_challenge=challenge-a");
  const fetchMock = vi.fn()
    .mockRejectedValueOnce(new Error("connection lost"))
    .mockResolvedValueOnce(Response.json({ ok: true, journey: {
      phase: "expired", challenge_id: "challenge-a", authorization_ref: null,
    } }));
  vi.stubGlobal("fetch", fetchMock);
  render(<PartnerSovereignTrustExecutionPanel applicationId="app-a" />);
  fireEvent.click(await screen.findByRole("button", { name: "Check saved request" }));
  expect(await screen.findByText("Request expired")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Execute signed decision" })).toBeNull();
  expect(screen.getByRole("button", { name: "Request new wallet approval" })).toBeTruthy();
  expect(fetchMock.mock.calls.every(([, init]) => init.method !== "POST")).toBe(true);
});

it("routes unavailable access to Applications without offering execution", async () => {
  window.history.replaceState(null, "", "/developers/launchpad?app=app-a&trust_app=app-a&trust_challenge=challenge-a");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ok: false }, { status: 403 })));
  render(<PartnerSovereignTrustExecutionPanel applicationId="app-a" />);
  expect((await screen.findByRole("link", { name: "Check application access" })).getAttribute("href"))
    .toBe("/account/applications#workspace-applications");
  expect(screen.queryByRole("button", { name: "Execute signed decision" })).toBeNull();
});
