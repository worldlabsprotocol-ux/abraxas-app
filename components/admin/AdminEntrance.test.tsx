// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "@/app/admin/layout";

const mocks = vi.hoisted(() => ({ signIn: vi.fn(), signOut: vi.fn(), fetch: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/partners" }));
vi.mock("@/components/admin/AdminShell", () => ({ AdminShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/sui/SuiAuthProvider", () => ({ useSuiAuthOptional: () => ({ signOut: mocks.signOut }) }));
vi.mock("@/lib/hooks/useGoogleSignIn", () => ({ useGoogleSignIn: () => ({
  signIn: mocks.signIn, busy: false, configured: true, disabled: false,
}) }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", mocks.fetch);
  window.history.replaceState(null, "", "/admin/partners?tab=account-recovery");
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Admin entrance", () => {
  it("offers Google sign-in with the current Admin destination and keeps Production PIN hidden", async () => {
    mocks.fetch.mockResolvedValue(Response.json({ strict: true, authorized: false, reason: "no_session" }));
    mocks.signIn.mockResolvedValue(false);
    render(<AdminLayout>Admin content</AdminLayout>);
    fireEvent.click(await screen.findByRole("button", { name: "Sign in with Google" }));
    expect(mocks.signIn).toHaveBeenCalledWith({ continuePath: "/admin/partners?tab=account-recovery" });
    expect(screen.queryByLabelText(/reviewer pin/i)).toBeNull();
    expect(screen.queryByText("Admin content")).toBeNull();
    expect(await screen.findByRole("alert")).toHaveTextContent("Try again");
  });

  it("recovers from a failed access check and keeps an unallowlisted account outside Admin", async () => {
    mocks.fetch.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(
      Response.json({ strict: true, authorized: false, reason: "email_not_allowlisted" }),
    );
    render(<AdminLayout>Admin content</AdminLayout>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not check");
    fireEvent.click(screen.getByRole("button", { name: "Retry access check" }));
    expect(await screen.findByText(/does not have Admin access/)).toBeVisible();
    expect(screen.queryByText("Admin content")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  it("rechecks an authorized session on focus and handles expiry", async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ strict: true, authorized: true, method: "email" }))
      .mockResolvedValueOnce(Response.json({ strict: true, authorized: false, reason: "no_session" }));
    render(<AdminLayout>Admin content</AdminLayout>);
    expect(await screen.findByText("Admin content")).toBeVisible();
    fireEvent.focus(window);
    expect(await screen.findByText(/session ended/)).toBeVisible();
    expect(screen.queryByText("Admin content")).toBeNull();
  });

  it("signs out through the existing browser session and clears the Admin view", async () => {
    mocks.fetch.mockResolvedValueOnce(Response.json({ strict: true, authorized: true, method: "email" }))
      .mockResolvedValueOnce(Response.json({ strict: true, authorized: false, reason: "no_session" }));
    mocks.signOut.mockResolvedValue(true);
    render(<AdminLayout>Admin content</AdminLayout>);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("button", { name: "Sign in with Google" })).toBeVisible();
    expect(mocks.signOut).toHaveBeenCalledOnce();
    expect(screen.queryByText("Admin content")).toBeNull();
  });
});
