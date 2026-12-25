// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartnerMembershipRecoveryPanel } from "./PartnerMembershipRecoveryPanel";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(post: () => Promise<Response>) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => url.includes("-preview") ? Promise.resolve(Response.json({
    ok: true,
    membership_status: "not_linked",
    entitlement: { kind: "admin_review_required" },
  })) : init?.method === "POST" ? post() : Promise.resolve(Response.json({ ok: true, request: null })));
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
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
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
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(button);
  expect((await screen.findByRole("alert")).textContent).toContain("check before submitting again");
  expect((button as HTMLButtonElement).disabled).toBe(true);
  expect((copy as HTMLButtonElement).disabled).toBe(true);
  expect(post).toHaveBeenCalledTimes(1);
});

it("restores only request metadata after remount and offers explicit renewal after expiry", async () => {
  const post = vi.fn();
  let expiresAt = new Date(Date.now() + 60_000).toISOString();
  vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => {
    if (init?.method === "POST") return post();
    return Promise.resolve(Response.json({ ok: true, request: {
      application_id: "app", partner_id: "partner", expires_at: expiresAt, consumed_at: null,
    } }));
  }));
  const first = render(<PartnerMembershipRecoveryPanel nativeAccountSignedIn />);
  await screen.findByText("Request awaiting administrator");
  expect((screen.getByRole("button", { name: "Copy attestation for administrator" }) as HTMLButtonElement).disabled).toBe(true);
  first.unmount();
  expiresAt = new Date(Date.now() - 60_000).toISOString();
  render(<PartnerMembershipRecoveryPanel nativeAccountSignedIn />);
  await screen.findByText("Request expired");
  fireEvent.click(screen.getByRole("button", { name: "Use these details to renew" }));
  expect((screen.getByRole("button", { name: "Renew expired request" }) as HTMLButtonElement).disabled).toBe(false);
  expect(post).not.toHaveBeenCalled();
});
