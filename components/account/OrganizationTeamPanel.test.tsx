// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OrganizationTeamPanel } from "./OrganizationTeamPanel";

const accountId = "abx_ac_" + "a".repeat(32);
const target = "abx_ac_" + "b".repeat(32);
const invitation = { id: "b4fa0172-077e-4dd3-94bf-7e03fd6d4aad", partner_id: "fixture-tenant", role: "admin", expires_at: "2099-01-01T00:00:00Z" };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("lets an owner send an account-bound administrator invitation in Applications", async () => {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") return Response.json({ ok: true });
    return Response.json(url.includes("?") ? { ok: true, role: "owner", members: [], invitations: [] }
      : { ok: true, invitations: [] });
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<OrganizationTeamPanel accountId={accountId} memberships={[{ partner_id: "fixture-tenant", role: "owner" }]}
    onMembershipChange={() => {}} />);
  fireEvent.change(await screen.findByLabelText(/Member.*account ID/), { target: { value: target } });
  fireEvent.click(screen.getByRole("button", { name: "Invite member" }));
  await screen.findByText(/Invitation sent/);
  expect(fetchMock).toHaveBeenCalledWith("/api/account/organization-team", expect.objectContaining({
    method: "POST", body: JSON.stringify({ action: "invite", partner: "fixture-tenant", target, role: "admin" }),
  }));
});

it("offers account-bound invitation acceptance before the invitee has a membership", async () => {
  const onMembershipChange = vi.fn();
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "POST"
    ? { ok: true } : { ok: true, invitations: [invitation] }));
  vi.stubGlobal("fetch", fetchMock);
  render(<OrganizationTeamPanel accountId={target} memberships={[]} onMembershipChange={onMembershipChange} />);
  fireEvent.click(await screen.findByRole("button", { name: "Accept invitation" }));
  await waitFor(() => expect(onMembershipChange).toHaveBeenCalledOnce());
  expect(fetchMock).toHaveBeenCalledWith("/api/account/organization-team", expect.objectContaining({
    method: "POST", body: JSON.stringify({ action: "accept", partner: "fixture-tenant", invitation: invitation.id }),
  }));
});
