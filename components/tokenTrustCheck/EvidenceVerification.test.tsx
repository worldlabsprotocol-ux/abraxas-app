// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EvidenceVerification } from "./EvidenceVerification";
import type { TokenAssessmentResponse } from "@/lib/tokenTrustCheck/assessment";

const digest = "a".repeat(64);

function renderEvidence() {
  const assessment = { evidence: { digest }, portable_evidence: {} } as TokenAssessmentResponse;
  render(<EvidenceVerification assessment={assessment} mint="test-mint" onBack={vi.fn()} onReset={vi.fn()} />);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("reports a digest copy only after the clipboard confirms it", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  renderEvidence();
  fireEvent.click(screen.getByRole("button", { name: "Copy digest" }));
  expect(await screen.findByText("Digest copied.")).toBeTruthy();
  expect(writeText).toHaveBeenCalledWith(digest);
});

it("keeps the digest available for manual copying when clipboard permission is denied", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
  renderEvidence();
  fireEvent.click(screen.getByRole("button", { name: "Copy digest" }));
  expect(await screen.findByText(/Select the digest and copy it manually/)).toBeTruthy();
  expect(screen.getByLabelText("Evidence Digest")).toHaveProperty("value", digest);
  expect(screen.queryByText("Digest copied.")).toBeNull();
});
