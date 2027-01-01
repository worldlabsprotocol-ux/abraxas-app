// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AccountLaunchpadApplications } from "./AccountLaunchpadApplications";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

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
