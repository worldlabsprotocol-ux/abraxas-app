// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { HomeProductIntro } from "./HomeProductIntro";

afterEach(cleanup);

it("explains Abraxas and connects the primary action and each learning stage to a real destination", () => {
  render(<HomeProductIntro />);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Every important action deserves proof.");
  expect(screen.getAllByRole("link", { name: "Get started" })).toHaveLength(1);
  expect(screen.getByRole("link", { name: "Get started" }).getAttribute("href")).toBe("#build-with-abraxas");
  expect(screen.getByRole("link", { name: "Verify a proof" }).getAttribute("href")).toBe("/verify");
  expect(screen.getByRole("heading", { name: "What is Abraxas?" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Sign in, then manage team access" }).getAttribute("href"))
    .toBe("/account/applications?return_to=organizations");
  expect(screen.getByRole("link", { name: "Set up a workspace" }).getAttribute("href")).toBe("#build-with-abraxas");
  expect(screen.getByRole("link", { name: "Check a proof" }).getAttribute("href")).toBe("/verify");
});
