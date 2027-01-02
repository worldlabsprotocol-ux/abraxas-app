// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RecoveryReviewPanel } from "./RecoveryReviewPanel";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const id = "a1fb4988-d84c-4657-a199-6883f54981b3";
const example = { id, tenant: "fixture", evidence_ref: "CASE-123", expires_at: "2099-01-01",
  own_request: false, already_reviewed: false, status: "pending", approvals: 0 };

it("keeps approval disabled for unverified evidence", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true, requests: [{ ...example, verified: false }] })));
  render(<RecoveryReviewPanel />);
  const button = await screen.findByRole("button", { name: "Approve evidence review" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
});

it("records a review without offering an ownership action", async () => {
  const request = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "POST"
    ? { ok: true } : { ok: true, requests: [{ ...example, verified: true }] }));
  vi.stubGlobal("fetch", request);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<RecoveryReviewPanel workforce />);
  fireEvent.click(await screen.findByRole("button", { name: "Approve evidence review" }));
  await screen.findByText("Decision recorded. Ownership has not changed.");
  expect(request).toHaveBeenCalledWith("/api/admin/workforce", expect.objectContaining({
    method: "POST", body: JSON.stringify({ action: "review_approve", invitation: id }),
  }));
  expect(screen.queryByRole("button", { name: /transfer|reassign/i })).toBeNull();
});

it("keeps the customer recovery link usable when the review list is empty", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true, requests: [] })));
  const { container } = render(<RecoveryReviewPanel />);
  expect(container.querySelector("#recovery-review")).not.toBeNull();
  await screen.findByText("No recovery requests to review right now.");
  expect(screen.queryByRole("button", { name: /approve|reject/i })).toBeNull();
});
