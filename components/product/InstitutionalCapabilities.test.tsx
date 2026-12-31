// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import InstitutionalPage from "@/app/institutional/page";

vi.mock("@/components/redesign/RedesignPage", () => ({
  RedesignPage: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));

it("shows the four planned capabilities without making them actionable", () => {
  render(<InstitutionalPage />);
  const section = within(screen.getByRole("region", { name: "Institutional capabilities" }));
  for (const name of ["Compliance attestations", "Custody authority", "Settlement evidence", "Fraud and risk evidence"]) {
    expect(section.getByRole("heading", { name })).toBeTruthy();
  }
  expect(section.getAllByText("Planned")).toHaveLength(4);
  expect(section.queryAllByRole("link")).toHaveLength(0);
  expect(section.queryAllByRole("button")).toHaveLength(0);
  expect(screen.getAllByRole("link", { name: /inspect evidence/i }).length).toBeGreaterThan(0);
});
