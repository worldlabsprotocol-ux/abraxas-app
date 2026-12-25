// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { NativeAccountMembershipRecoveryConsole } from "./NativeAccountMembershipRecoveryConsole";

const identity = { account_id: "fixture-account", partner_id: "fixture-partner", application_id: "fixture-app" };
const inspection = (kind: string) => ({ ok: true, ...identity, entitlement: { kind } });
afterEach(cleanup);

function open(result: object, status = 200) {
  const request = vi.fn((_: RequestInfo | URL, _init?: RequestInit) => Promise.resolve(Response.json({ ok: true })));
  request.mockResolvedValueOnce(Response.json(result, { status }));
  render(<NativeAccountMembershipRecoveryConsole adminRequest={request} />);
  fireEvent.change(screen.getByLabelText("Recovery attestation from requester"), { target: { value: "fixture-attestation" } });
  fireEvent.click(screen.getByRole("button", { name: "Check recovery eligibility" }));
  return request;
}

it("waits for explicit grant after server-verified enrollment, with no approval token", async () => {
  const request = open(inspection("server_verified_enrollment"));
  const approve = await screen.findByRole("button", { name: "Approve membership" });
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toEqual({ recovery_attestation: "fixture-attestation", inspect_only: true });
  fireEvent.click(approve);
  await screen.findByText("Membership grant applied.");
  expect(request.mock.calls[1][0]).toMatch(/partner-membership-invite$/);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject(identity);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).not.toHaveProperty("admin_ownership_approval");
});

it("requires a matching server approval before permitting a manual grant", async () => {
  const request = open(inspection("admin_review_required"));
  const review = await screen.findByRole("button", { name: "Record ownership review" });
  expect(screen.queryByRole("button", { name: "Approve membership" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Ownership review reason"), { target: { value: "Independent fixture evidence reviewed" } });
  fireEvent.change(screen.getByLabelText("Ownership evidence reference"), { target: { value: "fixture-evidence" } });
  request.mockResolvedValueOnce(Response.json({ ...inspection("admin_review_required"), application_id: "wrong" }));
  fireEvent.click(review);
  await screen.findByRole("alert");
  expect(screen.queryByRole("button", { name: "Approve membership" })).toBeNull();
  request.mockResolvedValueOnce(Response.json({ ...inspection("admin_review_required"), admin_ownership_approval: "fixture-approval" }));
  fireEvent.click(review);
  const approve = await screen.findByRole("button", { name: "Approve membership" });
  expect(request).toHaveBeenCalledTimes(3);
  fireEvent.click(approve);
  await waitFor(() => expect(request).toHaveBeenCalledTimes(4));
  expect(JSON.parse(String(request.mock.calls[3][1]?.body))).toMatchObject({ ...identity, admin_ownership_approval: "fixture-approval" });
});

it.each([["application_entitlement_conflict", 409], ["recovery_unavailable", 503], ["recovery_attestation_already_consumed_or_expired", 409]])(
  "blocks grant when eligibility reports %s", async (error, status) => {
    const request = open({ error }, status);
    await screen.findByRole("alert");
    expect(screen.queryByRole("button", { name: "Approve membership" })).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  },
);
