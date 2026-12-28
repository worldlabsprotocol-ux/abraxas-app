// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OwnerRecoveryIntake } from "./OwnerRecoveryIntake";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("records a tenant-bound reference without presenting an ownership approval", async () => {
  const request = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "POST"
    ? { ok: true } : { ok: true, requests: [] }));
  vi.stubGlobal("fetch", request);

  render(<OwnerRecoveryIntake partner="fixture-tenant" />);
  fireEvent.change(await screen.findByLabelText("Evidence reference"), { target: { value: "CASE-123" } });
  fireEvent.click(screen.getByRole("button", { name: "Record recovery request" }));
  await screen.findByText("Request recorded. Ownership has not changed.");
  expect(request).toHaveBeenCalledWith("/api/account/organization-team", expect.objectContaining({
    method: "POST", body: JSON.stringify({ partner: "fixture-tenant", action: "recovery_submit", target: "CASE-123" }),
  }));
  expect(screen.queryByRole("button", { name: /approve|assign/i })).toBeNull();
});
