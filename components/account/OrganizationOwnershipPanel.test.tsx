// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OrganizationOwnershipPanel } from "./OrganizationOwnershipPanel";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("lets the approved successor explicitly accept ownership in Applications", async () => {
  const id = "a1fb4988-d84c-4657-a199-6883f54981b3";
  const handover = { id, owner_id: "owner", successor_id: "successor", reviewer_id: "reviewer",
    expires_at: "2099-01-01T00:00:00Z", approved_at: "2026-01-01", completed_at: null, canceled_at: null };
  const request = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "POST"
    ? { ok: true } : { ok: true, handover_role: "admin", handovers: [handover] }));
  vi.stubGlobal("fetch", request);
  vi.spyOn(window, "confirm").mockReturnValue(true);

  render(<OrganizationOwnershipPanel partner="fixture" accountId="successor" administrators={[]} onChange={() => {}} />);
  expect(screen.queryByRole("button", { name: "Approve handover" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "Accept ownership" }));
  await screen.findByText("Ownership transferred. The previous owner is now an administrator.");
  expect(request).toHaveBeenCalledWith("/api/account/organization-team", expect.objectContaining({
    method: "POST", body: JSON.stringify({ partner: "fixture", action: "ownership_complete", invitation: id }),
  }));
});
