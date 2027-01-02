// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountLaunchpadApplications } from "./AccountLaunchpadApplications";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

const app = { id: "fixture-app", display_name: "Supplier verification", environment: "sandbox", status: "active" };

it("links the selected organization application to the exact Launchpad record", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    workspace: { partner_id: "fixture", display_name: "Fixture company", applications: [app] },
  })));
  render(<AccountLaunchpadApplications partnerId="fixture" canProvision={false} />);
  expect((await screen.findByRole("link", { name: "Open application" })).getAttribute("href"))
    .toBe("/developers/launchpad?app=fixture-app");
  expect(screen.queryByRole("link", { name: "Manage applications in Launchpad" })).toBeNull();
});

it("never renders another tenant's applications during a session switch", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    workspace: { partner_id: "other", display_name: "Other tenant", applications: [app] },
  })));
  render(<AccountLaunchpadApplications partnerId="fixture" canProvision />);
  expect(await screen.findByRole("alert")).toBeTruthy();
  expect(screen.queryByText(/Supplier verification/)).toBeNull();
});

it("hides the create action when the server denies provisioning", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({
    workspace: { partner_id: "fixture", display_name: "Fixture company", applications: [], can_create_application: false },
  })));
  render(<AccountLaunchpadApplications partnerId="fixture" canProvision />);
  expect(await screen.findByText("No applications are available for this organization.")).toBeTruthy();
  expect(screen.queryByRole("link", { name: "Manage applications in Launchpad" })).toBeNull();
});

it("restores receipt history for the requested application only after workspace authorization", async () => {
  window.history.replaceState(null, "", "/account/applications?receipt_application=fixture-app");
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith("?view=receipts")) return Response.json({ ok: true, receipts: [], next_cursor: null });
    if (url.endsWith("?limit=20")) return Response.json({ ok: true, events: [] });
    return Response.json({
      workspace: { partner_id: "fixture", display_name: "Fixture company", applications: [app] },
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<QueryClientProvider client={new QueryClient()}>
    <AccountLaunchpadApplications partnerId="fixture" canProvision={false} />
  </QueryClientProvider>);
  expect(await screen.findByText(/^No saved receipts on this page\./)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/launchpad/applications/fixture-app/activity?view=receipts", expect.anything());
});
