// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AccountApplicationsPage from "@/app/account/applications/page";

const mocks = vi.hoisted(() => ({
  overview: vi.fn(),
  invalidateQueries: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));
vi.mock("@/lib/hooks/useAccountOverview", () => ({
  useAccountOverview: mocks.overview,
  ACCOUNT_OVERVIEW_QUERY_KEY: "account-overview",
}));
vi.mock("@/components/redesign/RedesignPage", () => ({
  RedesignPage: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/account/NativeAccountSolanaPanel", () => ({
  NativeAccountSolanaPanel: () => <button>Sign in with your wallet</button>,
}));
vi.mock("@/components/account/PartnerLaunchpadSessionPanel", () => ({
  PartnerLaunchpadSessionPanel: ({ signedIn }: { signedIn: boolean }) =>
    <p>{signedIn ? "Authorized applications" : "Organization approval required"}</p>,
}));
vi.mock("@/components/account/RecoveryReviewPanel", () => ({
  RecoveryReviewPanel: () => <p>Recovery requests</p>,
}));

afterEach(cleanup);

function renderApplications(account: boolean, partner: boolean, state = {}) {
  mocks.overview.mockReturnValue({
    data: {
      native_account: { authenticated: account, account_id: account ? "account" : null, partner_memberships: [] },
      partner_console: { authenticated: partner },
    },
    refetch: vi.fn(), isPending: false, isError: false, ...state,
  });
  render(<AccountApplicationsPage />);
}

describe("Applications entry", () => {
  it("shows a single sign-in path and no application or recovery controls for signed-out customers", () => {
    renderApplications(false, false);
    expect(screen.getAllByRole("button", { name: "Sign in with your wallet" })).toHaveLength(1);
    expect(screen.queryByText("Organization approval required")).not.toBeInTheDocument();
    expect(screen.queryByText("Recovery requests")).not.toBeInTheDocument();
  });

  it("offers application setup without treating wallet sign-in as organization approval", () => {
    renderApplications(true, false);
    expect(screen.getByRole("link", { name: "Create application" })).toHaveAttribute("href", "/#build-with-abraxas");
    expect(screen.getByText("Organization approval required")).toBeInTheDocument();
    expect(screen.queryByText("Authorized applications")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign in with your wallet" })).not.toBeInTheDocument();
  });

  it("shows applications for approved access and retains recovery", () => {
    renderApplications(true, true);
    expect(screen.getByText("Authorized applications")).toBeInTheDocument();
    expect(screen.getByText("Recovery requests")).toBeInTheDocument();
  });

  it("offers retry and hides stale access controls if the account check fails", () => {
    renderApplications(true, true, { isError: true });
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("Authorized applications")).not.toBeInTheDocument();
  });
});
