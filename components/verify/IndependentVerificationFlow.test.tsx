// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { IndependentVerificationFlow } from "./IndependentVerificationFlow";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("checks the exact saved receipt without asking the customer to paste JSON", async () => {
  const bundle = { decision_receipt: { id: "receipt-a" } };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true, bundle }))
    .mockResolvedValueOnce(Response.json({ ok: false }, { status: 503 }));
  vi.stubGlobal("fetch", fetch);
  const launchpadHref = "/developers/launchpad?app=app-a&view=test&trust_app=app-a&trust_challenge=challenge-a";
  render(<IndependentVerificationFlow receiptId="receipt-a" launchpadHref={launchpadHref} />);

  expect(screen.getByRole("link", { name: "Back to this application in Launchpad" }).getAttribute("href")).toBe(launchpadHref);
  fireEvent.click(screen.getByRole("button", { name: "Check saved receipt" }));
  await screen.findByText(/couldn’t check this receipt/i);
  expect(fetch).toHaveBeenNthCalledWith(1, "/api/receipts/receipt-a/portable-verification", expect.anything());
  expect(fetch).toHaveBeenNthCalledWith(2, "/api/developers/verification-first/verify-bundle", expect.objectContaining({
    body: JSON.stringify({ bundle }),
  }));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("heading", { name: "Valid" })).toBeNull();
});

it("never checks a different receipt returned by the export endpoint", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({
    ok: true,
    bundle: { decision_receipt: { id: "receipt-b" } },
  }));
  vi.stubGlobal("fetch", fetch);
  render(<IndependentVerificationFlow receiptId="receipt-a" />);

  fireEvent.click(screen.getByRole("button", { name: "Check saved receipt" }));
  await screen.findByText(/could not be loaded/i);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("heading", { name: "Valid" })).toBeNull();
});

it("puts public receipt checking ahead of optional teaching examples", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ok: true })));
  render(<IndependentVerificationFlow />);
  expect(screen.getByRole("button", { name: "Open a receipt file" })).toBeTruthy();
  expect(screen.getByText("Practice example").closest("details")?.open).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Open a receipt file" }));

  const input = screen.getByLabelText("Receipt file");
  const read = vi.fn().mockResolvedValue('{"decision_receipt":{"id":"receipt-a"}}');
  fireEvent.change(input, { target: { files: [{ size: 38, text: read }] } });
  await screen.findByDisplayValue('{"decision_receipt":{"id":"receipt-a"}}');
  expect(read).toHaveBeenCalledOnce();
  expect(screen.getByRole("textbox", { name: "Receipt file contents" }).getAttribute("translate")).toBe("no");
});
