// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { CustomerApplicationActivity } from "./CustomerApplicationActivity";
import { CustomerWorkspaceSummary } from "./CustomerWorkspaceSummary";

function renderInWorkspace(child: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{child}</QueryClientProvider>);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows only customer activity and keeps recorded checks distinct from current validity", async () => {
  const fetch = vi.fn(async () => Response.json({
    ok: true,
    events: [
      { id: "a", event_type: "receipt_verified", created_at: null, metadata: { receipt_id: "hidden-receipt" } },
      { id: "b", event_type: "credential_rotated", created_at: null },
    ],
  }));
  vi.stubGlobal("fetch", fetch);
  renderInWorkspace(<CustomerApplicationActivity partnerId="organization" applicationId="application" />);
  expect(await screen.findByText("Result verified")).toBeTruthy();
  expect(screen.queryByText(/hidden-receipt|credential rotated/i)).toBeNull();
  expect(screen.getByRole("link", { name: "Check a receipt file" }).getAttribute("href")).toBe("/verify");
  expect(fetch).toHaveBeenCalledWith("/api/launchpad/applications/application/activity?limit=20", expect.anything());
});

it("shows denied activity as an access problem and can recover on retry", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({}, { status: 403 }))
    .mockResolvedValueOnce(Response.json({ ok: true, events: [] }));
  vi.stubGlobal("fetch", fetch);
  renderInWorkspace(<CustomerApplicationActivity partnerId="organization" applicationId="application" />);
  expect((await screen.findByRole("alert")).textContent).toContain("no longer have access");
  fireEvent.click(screen.getByRole("button", { name: "Retry activity" }));
  expect(await screen.findByText(/No recent activity/)).toBeTruthy();
});

it("shows the account’s active organization and counts only unexpired invitations", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    ok: true,
    invitations: [{ expires_at: "2999-01-01T00:00:00Z" }, { expires_at: "2000-01-01T00:00:00Z" }],
  })));
  renderInWorkspace(<CustomerWorkspaceSummary activePartner="org-a" account={{
    authenticated: true, account_id: "account", auth_method: null, partner_membership_count: 1,
    partner_memberships: [{ partner_id: "org-a", role: "owner" }],
  }} />);
  expect(screen.getByRole("listitem").textContent).toContain("org-a · owner · Open in this workspace");
  expect(screen.getByRole("link", { name: "Open applications" }).getAttribute("href"))
    .toBe("/account/applications?organization=org-a#workspace-applications");
  expect((await screen.findByRole("link", { name: "Review pending invitations (1)" })).getAttribute("href"))
    .toBe("/account/organizations");
});
