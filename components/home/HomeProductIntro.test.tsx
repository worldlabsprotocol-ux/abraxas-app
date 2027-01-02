// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { HomeProductIntro } from "./HomeProductIntro";

afterEach(cleanup);

it("offers one setup action and keeps proof verification publicly reachable", () => {
  render(<HomeProductIntro />);
  const hero = screen.getByRole("banner");
  expect(within(hero).getByRole("heading", { level: 1 })).toHaveTextContent(
    "Every important action deserves proof.",
  );
  expect(within(hero).getByRole("img")).toHaveAttribute("sizes", "148px");
  expect(within(hero).getByRole("link", { name: "Get started" })).toHaveAttribute(
    "href",
    "#build-with-abraxas",
  );
  expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/account");
  expect(screen.getByRole("link", { name: "Verify a proof" })).toHaveAttribute("href", "/verify");
  for (const href of ["/verify", "/passport", "/token-trust-check", "#build-with-abraxas"]) {
    expect(screen.getAllByRole("link").filter((link) => link.getAttribute("href") === href)).toHaveLength(1);
  }
});
