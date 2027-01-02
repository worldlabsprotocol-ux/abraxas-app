"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { adminCallbackMessage } from "@/lib/admin/adminOAuthCallbackFailure";
import { AdminShell } from "@/components/admin/AdminShell";
import { useSuiAuthOptional } from "@/components/sui/SuiAuthProvider";
import { shouldUseProductionBrowserSessionAdminUi, resolveRuntimeBrowserOrigin } from "@/lib/admin/productionAdminSessionUi";
import { ADMIN_SIGN_IN_ATTEMPT_KEY, normalizeAdminContinuePath } from "@/lib/auth/holderContinuePath";
import { useGoogleSignIn } from "@/lib/hooks/useGoogleSignIn";

type Access = {
  status: "loading" | "denied" | "unavailable" | "authorized";
  strict: boolean;
  workforceOnly?: boolean;
  method?: string | null;
  reason?: string;
};

const buttonStyle = {
  padding: "0.7rem 1rem", borderRadius: 8, border: "1px solid var(--border)",
  background: "var(--surface)", color: "var(--text-primary)", fontWeight: 600,
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const workforceOnly = pathname === "/admin/workforce";
  const auth = useSuiAuthOptional();
  const google = useGoogleSignIn();
  const sequence = useRef(0);
  const wasAuthorized = useRef(false);
  const [access, setAccess] = useState<Access>({ status: "loading", strict: true });
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");

  const checkAccess = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const endpoint = workforceOnly ? "/api/admin/workforce?view=access" : "/api/admin/access";
      const response = await fetch(endpoint, { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("Admin access check unavailable");
      const data = await response.json() as {
        authorized?: boolean; strict?: boolean; method?: string | null; reason?: string;
      };
      if (request !== sequence.current) return;
      const strict = data.strict === true ||
        shouldUseProductionBrowserSessionAdminUi(process.env, resolveRuntimeBrowserOrigin());
      const authorized = data.authorized === true && (!strict || data.method === "email");
      if (authorized) wasAuthorized.current = true;
      setAccess({ status: authorized ? "authorized" : "denied", strict, workforceOnly, method: data.method, reason: data.reason });
    } catch {
      if (request === sequence.current) setAccess({ status: "unavailable", strict: true, workforceOnly });
    }
  }, [workforceOnly]);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("admin_sign_in")) {
      const message = adminCallbackMessage(url.searchParams.get("admin_sign_in"));
      if (message) setActionError(message);
      url.searchParams.delete("admin_sign_in");
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
    void checkAccess();
    const onFocus = () => { void checkAccess(); };
    window.addEventListener("focus", onFocus);
    return () => {
      sequence.current++;
      window.removeEventListener("focus", onFocus);
    };
  }, [checkAccess, pathname]);

  useEffect(() => {
    if (access.status !== "authorized") return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void checkAccess();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [access.status, checkAccess]);

  async function submitPin(event: FormEvent) {
    event.preventDefault();
    setActionError("");
    setBusy(true);
    try {
      const response = await fetch("/api/admin/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (!response.ok) {
        setActionError(response.status === 503 ? "The reviewer PIN is unavailable." : "The reviewer PIN was rejected.");
        return;
      }
      setPin("");
      await checkAccess();
    } catch {
      setActionError("Could not verify the reviewer PIN. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function startGoogleSignIn() {
    setActionError("");
    const continuePath = normalizeAdminContinuePath(window.location.pathname + window.location.search)
      ?? normalizeAdminContinuePath(window.location.pathname) ?? "/admin";
    try {
      sessionStorage.setItem(ADMIN_SIGN_IN_ATTEMPT_KEY, continuePath);
    } catch { /* Signed OAuth continuation still works without tab storage. */ }
    if (!(await google.signIn({ continuePath }))) {
      try {
        sessionStorage.removeItem(ADMIN_SIGN_IN_ATTEMPT_KEY);
      } catch { /* The return path is optional for retry. */ }
      setActionError("Google sign-in could not start. Try again.");
    }
  }

  async function signOut() {
    if (!auth) return;
    setActionError("");
    setBusy(true);
    try {
      const signedOut = await auth.signOut();
      if (!signedOut) setActionError("Could not end your browser session. Try signing out again.");
      else wasAuthorized.current = false;
      await checkAccess();
    } finally {
      setBusy(false);
    }
  }

  const signOutButton = auth && (access.method === "email" || access.reason === "email_not_allowlisted") ? (
    <button type="button" style={buttonStyle} disabled={busy || google.busy} onClick={() => void signOut()}>
      {busy ? "Signing out…" : "Sign out"}
    </button>
  ) : null;

  if (access.workforceOnly !== workforceOnly && access.status !== "loading") {
    return <p role="status">Checking admin access…</p>;
  }

  if (access.status === "authorized") {
    return (
      <AdminShell workforceOnly={workforceOnly}>
        {signOutButton && <div style={{ padding: "0.75rem 1rem", textAlign: "right" }}>{signOutButton}</div>}
        {actionError && <p role="alert" style={{ paddingInline: "1rem" }}>{actionError}</p>}
        {children}
      </AdminShell>
    );
  }

  return (
    <div data-theme="dark" className="abx-admin-shell" style={{ display: "grid", placeItems: "center", padding: "1.5rem", color: "var(--text-primary)" }}>
      <section aria-labelledby="admin-access-title" style={{ maxWidth: 400, width: "100%", textAlign: "center" }}>
        <h1 id="admin-access-title" style={{ fontSize: "1.25rem", marginBottom: "0.5rem" }}>
          {access.status === "loading" ? "Checking admin access" : "Admin access required"}
        </h1>
        {access.status === "unavailable" && <p role="alert">Could not check Admin access. Try again.</p>}
        {access.status === "denied" && (
          <>
            <p role="status">
              {access.reason === "email_not_allowlisted"
                ? "This Google account does not have Admin access. Choose an authorized account."
                : wasAuthorized.current
                  ? "Your Admin session ended. Sign in again to continue."
                  : "Sign in with an authorized Admin Google account."}
            </p>
            <button type="button" style={buttonStyle} disabled={busy || google.disabled} onClick={() => void startGoogleSignIn()}>
              {google.busy ? "Opening Google…" : "Sign in with Google"}
            </button>
            {!google.configured && <p>Google sign-in is unavailable in this environment.</p>}
            {!access.strict && (
              <form onSubmit={(event) => void submitPin(event)} style={{ display: "grid", gap: "0.5rem", marginTop: "1rem" }}>
                <label htmlFor="reviewer-pin">Reviewer PIN (non-production)</label>
                <input id="reviewer-pin" type="password" value={pin} onChange={(event) => setPin(event.target.value)} />
                <button type="submit" style={buttonStyle} disabled={busy || google.busy}>Continue with PIN</button>
              </form>
            )}
          </>
        )}
        {actionError && <p role="alert">{actionError}</p>}
        {access.status !== "loading" && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", gap: "0.75rem", marginTop: "1rem" }}>
            <button type="button" style={buttonStyle} disabled={busy || google.busy} onClick={() => void checkAccess()}>
              Retry access check
            </button>
            {signOutButton}
            <Link href="/">Back to site</Link>
          </div>
        )}
      </section>
    </div>
  );
}
