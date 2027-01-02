"use client";

import { useEffect, useState } from "react";
import { Btn } from "@/components/redesign/ui";

export type SandboxKeyHandoff =
  | { kind: "issued"; key: string }
  | { kind: "replay" | "missing" };

export function readSandboxKeyHandoff(response: { api_key_shown_once?: unknown; application?: { idempotency_replay?: unknown } }): SandboxKeyHandoff {
  if (response.application?.idempotency_replay === true) return { kind: "replay" };
  const key = response.api_key_shown_once;
  return typeof key === "string" && /^abx_test_[A-Za-z0-9_-]{32}$/.test(key)
    ? { kind: "issued", key }
    : { kind: "missing" };
}

export function SandboxOneTimeKeyHandoff({
  handoff, onContinue, onDiscardKey,
}: {
  handoff: SandboxKeyHandoff;
  onContinue: () => void;
  onDiscardKey: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const key = handoff.kind === "issued" ? handoff.key : null;

  useEffect(() => {
    if (!key) return;
    const warnOnLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const discardOnRestore = (event: PageTransitionEvent) => {
      if (event.persisted) onDiscardKey();
    };
    window.addEventListener("beforeunload", warnOnLeave);
    window.addEventListener("pageshow", discardOnRestore);
    return () => {
      window.removeEventListener("beforeunload", warnOnLeave);
      window.removeEventListener("pageshow", discardOnRestore);
    };
  }, [key, onDiscardKey]);

  async function copyKey() {
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      setCopyStatus("Copied. Save the key in your approved secret store.");
    } catch {
      setCopyStatus("Clipboard access failed. Select and copy the key manually before continuing.");
    }
  }

  return (
    <section aria-label="Sandbox API key handoff" style={{ display: "grid", gap: "0.75rem", maxWidth: "100%" }}>
      <h3 style={{ margin: 0 }}>{key ? "Save your sandbox API key" : "Sandbox workspace ready"}</h3>
      {key ? (
        <>
          <p style={{ margin: 0 }}>This key is shown once. Save it in your approved secret store before continuing or leaving this page.</p>
          <code translate="no" className="notranslate" style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap", userSelect: "all" }}>{key}</code>
          <div><Btn size="sm" variant="secondary" onClick={() => void copyKey()}>Copy Key</Btn></div>
          {copyStatus && <p role="status" style={{ margin: 0 }}>{copyStatus}</p>}
          <label style={{ display: "flex", alignItems: "baseline", gap: "0.5rem" }}>
            <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} />
            I saved the API key.
          </label>
        </>
      ) : (
        <p role="status" style={{ margin: 0 }}>
          {handoff.kind === "replay"
            ? "This workspace already exists. The original API key was shown only when it was issued and cannot be recovered here."
            : "No one-time key was available in this response. Continuing opens the workspace. It will not reveal an existing key."}
        </p>
      )}
      <div><Btn size="sm" disabled={Boolean(key) && !saved} onClick={onContinue}>Continue to workspace</Btn></div>
    </section>
  );
}
