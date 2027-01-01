// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LanguageSelector } from "./LanguageSelector";
import { CustomerJourneyNav } from "./account/CustomerJourneyNav";
import { LANG_STORAGE_KEY } from "@/lib/i18n/googleTranslate";

const mocks = vi.hoisted(() => ({ apply: vi.fn() }));
vi.mock("@/lib/i18n/googleTranslate", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/i18n/googleTranslate")>(),
  applyGoogleTranslateLanguage: mocks.apply,
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.getElementById("abraxas-gt-script")?.remove();
  document.getElementById("abraxas-gt-root")?.remove();
  document.documentElement.lang = "en";
  document.documentElement.setAttribute("translate", "no");
  mocks.apply.mockReset();
});

it("keeps English local until requested and restores keyboard focus when the menu closes", () => {
  render(<LanguageSelector compact />);
  const trigger = screen.getByRole("button", { name: "Change language" });
  expect(document.getElementById("abraxas-gt-script")).toBeNull();
  fireEvent.click(trigger);
  const group = screen.getByRole("group", { name: "Choose a display language" });
  expect(group.contains(document.activeElement)).toBe(true);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  expect(screen.queryByRole("group")).toBeNull();
  expect(document.activeElement).toBe(trigger);
});

it("uses one translation widget and synchronizes both responsive selectors", async () => {
  mocks.apply.mockResolvedValue(true);
  render(<><LanguageSelector /><LanguageSelector compact /></>);
  const [desktop, mobile] = screen.getAllByRole("button", { name: "Change language" });
  fireEvent.click(desktop);
  fireEvent.click(within(screen.getByRole("group")).getByRole("button", { name: /Español/ }));
  await waitFor(() => expect(document.documentElement.lang).toBe("es"));
  expect(mocks.apply).toHaveBeenCalledOnce();
  expect(document.querySelectorAll("#abraxas-gt-root")).toHaveLength(1);
  expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe("es");
  expect(mobile.textContent).toContain("ES");
});

it("returns both selectors to English when automatic translation is unavailable", async () => {
  mocks.apply.mockResolvedValue(false);
  render(<><LanguageSelector /><LanguageSelector compact /></>);
  fireEvent.click(screen.getAllByRole("button", { name: "Change language" })[1]);
  fireEvent.click(within(screen.getByRole("group")).getByRole("button", { name: /Français/ }));
  expect(await screen.findByRole("status")).toHaveProperty("textContent", "Translation is unavailable. Showing English.");
  expect(document.documentElement.lang).toBe("en");
  expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe("en");
  expect(screen.getAllByRole("button", { name: "Change language" }).every(button => button.textContent?.includes("EN"))).toBe(true);
});

it("keeps the selected application in the return link and marks the current page", () => {
  const { container } = render(<CustomerJourneyNav current="launchpad" applicationId="app-a" launchpadHref="/developers/launchpad?app=app-a" />);
  expect(container.querySelector(".abx-customer-journey-nav")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Applications" }).getAttribute("href"))
    .toBe("/account/applications?receipt_application=app-a#workspace-applications");
  expect(screen.getByRole("link", { name: "Launchpad" }).getAttribute("aria-current")).toBe("page");
});

it("always includes Launchpad so customers can return to their workspace", () => {
  render(<CustomerJourneyNav current="verify" applicationId="app-b" />);
  expect(screen.getByRole("link", { name: "Launchpad" }).getAttribute("href"))
    .toBe("/developers/launchpad?app=app-b");
  expect(screen.getByRole("link", { name: "Check a proof" }).getAttribute("aria-current")).toBe("page");
});

it("does not report a language as applied when the provider does not offer it", async () => {
  const { applyGoogleTranslateLanguage } = await vi.importActual<typeof import("@/lib/i18n/googleTranslate")>("@/lib/i18n/googleTranslate");
  const combo = document.createElement("select");
  combo.className = "goog-te-combo";
  combo.innerHTML = '<option value="es">Español</option>';
  const change = vi.fn();
  combo.addEventListener("change", change);
  document.body.appendChild(combo);
  try {
    expect(await applyGoogleTranslateLanguage("fr")).toBe(false);
    expect(change).not.toHaveBeenCalled();
    expect(await applyGoogleTranslateLanguage("es")).toBe(true);
    expect(change).toHaveBeenCalledOnce();
  } finally {
    combo.remove();
  }
});
