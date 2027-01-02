// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CustomerReceiptHistory } from "./CustomerReceiptHistory";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderHistory() {
  const client = new QueryClient();
  render(<QueryClientProvider client={client}>
    <CustomerReceiptHistory partnerId="org-a" applicationId="app-a" />
  </QueryClientProvider>);
}

it("opens the exact recorded receipt, preserves its Launchpad context, and pages older receipts", async () => {
  const receipt = {
    id: "receipt-a", challenge_id: "wsc_first", decision: "approved", status: "revoked",
    action: "partner_flow:evaluate", recorded_at: "2025-01-02T03:04:05Z", environment: "sandbox",
  };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true, receipts: [receipt], next_cursor: "wsc_first" }))
    .mockResolvedValueOnce(Response.json({ ok: true, bundle: { decision_receipt: { id: receipt.id } } }))
    .mockResolvedValueOnce(Response.json({ ok: true, receipts: [], next_cursor: null }));
  vi.stubGlobal("fetch", fetch);
  renderHistory();

  expect(await screen.findByText(/Sandbox · Revoked/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Open receipt" }));
  const verify = await screen.findByRole("link", { name: "Open hosted verify" });
  expect(verify.getAttribute("href")).toBe("/verify?mode=receipt&receipt_id=receipt-a&app=app-a&trust_challenge=wsc_first");
  expect(screen.getByRole("button", { name: "Download receipt file" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Older receipts" }));
  expect(await screen.findByText(/^No saved receipts on this page\./)).toBeTruthy();
  expect(fetch).toHaveBeenNthCalledWith(3, "/api/launchpad/applications/app-a/activity?view=receipts&cursor=wsc_first", expect.anything());
  expect(screen.queryByRole("link", { name: "Open hosted verify" })).toBeNull();
});

it("shows denied access without displaying receipt actions", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({}, { status: 403 })));
  renderHistory();
  expect((await screen.findByRole("alert")).textContent).toContain("don’t have access");
  expect(screen.queryByRole("button", { name: "Open receipt" })).toBeNull();
});
