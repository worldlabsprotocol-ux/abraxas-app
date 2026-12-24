// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartnerMembershipRecoveryPanel } from "./PartnerMembershipRecoveryPanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(post: () => Promise<Response>) {
  const fetchMock = vi.fn((url: string) => url.includes("-preview") ? Promise.resolve(Response.json({
    ok: true,
    membership_status: "not_linked",
    entitlement: { kind: "admin_review_required" },
  })) : post());
  vi.stubGlobal("fetch", fetchMock);
  render(<PartnerMembershipRecoveryPanel nativeAccountSignedIn defaultApplicationId="app" defaultPartnerId="partner" />);
  return {
    button: screen.getByRole("button", { name: "Request authorized access" }),
    copy: screen.getByRole("button", { name: "Copy attestation for administrator" }),
  };
}

it("enables copying after successful issuance and prevents a repeat submission", async () => {
  let finish!: (response: Response) => void;
  const post = vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; }));
  const { button, copy } = setup(post);
  fireEvent.click(button);
  fireEvent.click(button);
  expect(post).toHaveBeenCalledTimes(1);
  finish(Response.json({
    ok: true, account_id: "account", application_id: "app", partner_id: "partner",
    recovery_attestation: "fixture", attestation_id: "id", expires_at: "2030-01-01T00:00:00Z",
  }));
  await waitFor(() => expect((copy as HTMLButtonElement).disabled).toBe(false));
  expect((button as HTMLButtonElement).disabled).toBe(true);
});

it("reports an interrupted submission and blocks an immediate retry", async () => {
  const post = vi.fn().mockRejectedValue(new TypeError("network error"));
  const { button, copy } = setup(post);
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toContain("check before submitting again");
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect((copy as HTMLButtonElement).disabled).toBe(true);
  expect(post).toHaveBeenCalledTimes(1);
});
