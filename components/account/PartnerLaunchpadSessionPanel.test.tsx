// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PartnerLaunchpadSessionPanel } from "./PartnerLaunchpadSessionPanel";

vi.mock("next/navigation", () => ({ usePathname: () => "/account/applications" }));
vi.mock("./AccountLaunchpadApplications", () => ({
  AccountLaunchpadApplications: ({ partnerId }: { partnerId: string }) => <p>Applications for {partnerId}</p>,
}));
vi.mock("@/components/account/PartnerMembershipRecoveryPanel", () => ({ PartnerMembershipRecoveryPanel: () => null }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("keeps the current workspace open after the server denies an organization switch", async () => {
  const fetchMock = vi.fn(async (url: string) => url === "/api/auth/native/session"
    ? Response.json({ authenticated: true, account_id: "fixture-account" })
    : Response.json({ ok: false, error: "private diagnostic" }, { status: 403 }));
  vi.stubGlobal("fetch", fetchMock);
  const onSessionChange = vi.fn();
  render(<PartnerLaunchpadSessionPanel signedIn partnerId="team-a" onSessionChange={onSessionChange}
    linkedMemberships={[{ partner_id: "team-a", role: "owner" }, { partner_id: "team-b", role: "operator" }]} />);
  fireEvent.click(await screen.findByRole("button", { name: "Switch to team-b" }));
  expect(await screen.findByText(/doesn’t have access to that organization/)).toBeTruthy();
  expect(screen.getByText("Applications for team-a")).toBeTruthy();
  expect(screen.queryByText("private diagnostic")).toBeNull();
  expect(onSessionChange).not.toHaveBeenCalled();
  expect(fetchMock).toHaveBeenCalledWith("/api/launchpad/auth/session", expect.objectContaining({
    method: "POST", body: JSON.stringify({ partner_id: "team-b" }),
  }));
});
