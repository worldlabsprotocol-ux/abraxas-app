// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { readSandboxKeyHandoff, SandboxOneTimeKeyHandoff } from "./SandboxOneTimeKeyHandoff";
import { WelcomeStartSandboxFlow } from "./WelcomeStartSandboxFlow";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/components/account/NativeAccountPasskeyPanel", () => ({
  NativeAccountPasskeyPanel: ({ onSuccess, label }: { onSuccess: (id: string) => void; label: string }) => (
    <button type="button" onClick={() => onSuccess("fixture-account")}>{label}</button>
  ),
}));
const key = "abx_test_" + "x".repeat(32);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); mocks.push.mockReset(); });

it("displays a fixture key once, copies only on request, and waits for acknowledgment", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const onContinue = vi.fn();
  render(<SandboxOneTimeKeyHandoff handoff={readSandboxKeyHandoff({ api_key_shown_once: key })}
    onContinue={onContinue} onDiscardKey={() => undefined} />);
  expect(screen.getByText(key)).toBeTruthy();
  const next = screen.getByRole("button", { name: "Continue to workspace" }) as HTMLButtonElement;
  expect(next.disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Copy Key" }));
  await screen.findByRole("status");
  expect(writeText).toHaveBeenCalledWith(key);
  expect(next.disabled).toBe(true);
  fireEvent.click(screen.getByRole("checkbox", { name: "I saved the API key." }));
  fireEvent.click(next);
  expect(onContinue).toHaveBeenCalledOnce();
  expect(localStorage.length + sessionStorage.length).toBe(0);
});

it("never accepts a key on replay or reveals a malformed key", () => {
  expect(readSandboxKeyHandoff({ application: { idempotency_replay: true }, api_key_shown_once: key })).toEqual({ kind: "replay" });
  expect(readSandboxKeyHandoff({})).toEqual({ kind: "missing" });
  expect(readSandboxKeyHandoff({ api_key_shown_once: "not-a-sandbox-key" })).toEqual({ kind: "missing" });
});

it("discards the reveal when the browser restores a cached page", () => {
  const discard = vi.fn();
  render(<SandboxOneTimeKeyHandoff handoff={{ kind: "issued", key }} onContinue={() => undefined} onDiscardKey={discard} />);
  const restore = new Event("pageshow");
  Object.defineProperty(restore, "persisted", { value: true });
  window.dispatchEvent(restore);
  expect(discard).toHaveBeenCalledOnce();
});

it("keeps Welcome in place on interruption and waits for key acknowledgment on retry", async () => {
  const api = vi.fn().mockRejectedValueOnce(new TypeError("fixture network interruption"))
    .mockResolvedValueOnce(Response.json({ ok: true, api_key_shown_once: key }));
  vi.stubGlobal("fetch", api);
  render(<WelcomeStartSandboxFlow />);
  fireEvent.click(screen.getByRole("button", { name: "Create passkey account" }));
  fireEvent.click(screen.getByRole("button", { name: "Start sandbox" }));
  await screen.findByText("Sandbox enrollment failed.");
  expect(mocks.push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Start sandbox" }));
  await screen.findByText(key);
  expect(mocks.push).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox", { name: "I saved the API key." }));
  fireEvent.click(screen.getByRole("button", { name: "Continue to workspace" }));
  expect(mocks.push).toHaveBeenCalledWith("/developers/launchpad");
  expect(screen.queryByText(key)).toBeNull();
});
