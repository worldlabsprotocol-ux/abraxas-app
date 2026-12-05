// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { IntegrationStudioWorkspace } from "./IntegrationStudioWorkspace";
import { useIntegrationStudioOperational } from "./integrationStudioOperationalContext";

vi.mock("next/navigation", () => ({
  usePathname: () => "/developers/integration-studio",
  useSearchParams: () => new URLSearchParams(),
}));

function OperationalConsumer({ label }: { label: string }) {
  const { signedIn } = useIntegrationStudioOperational();
  return <span>{label}: {signedIn ? "signed in" : "signed out"}</span>;
}

it("provides operational context to the guide, canvas and inspector without a caller wrapper", () => {
  render(
    <IntegrationStudioWorkspace inspector={<OperationalConsumer label="Inspector" />}>
      <OperationalConsumer label="Canvas" />
    </IntegrationStudioWorkspace>,
  );
  expect(screen.getByRole("status")).toBeTruthy();
  expect(screen.getByText("Canvas: signed out")).toBeTruthy();
  expect(screen.getByText("Inspector: signed out")).toBeTruthy();
});
