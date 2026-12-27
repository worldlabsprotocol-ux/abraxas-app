const ADMIN_CALLBACK_MESSAGES = {
  canceled: "Google sign-in was canceled. Choose an authorized account to try again.",
  provider: "Google could not complete sign-in. Try again.",
  missing_token: "Google did not return a sign-in response. Start sign-in again.",
  oauth_state: "The Google sign-in request could not be verified. Start sign-in again.",
  identity: "Abraxas could not verify the Google sign-in. Try again.",
  browser_session: "Abraxas could not establish a browser session. Try again.",
  retry: "Google sign-in did not complete. Try again.",
} as const;

export type AdminCallbackFailure = keyof typeof ADMIN_CALLBACK_MESSAGES;
export type OAuthCallbackStage = "oauth_state" | "identity" | "browser_session";

export function adminCallbackMessage(code: string | null): string | null {
  if (!code || !Object.prototype.hasOwnProperty.call(ADMIN_CALLBACK_MESSAGES, code)) return null;
  return ADMIN_CALLBACK_MESSAGES[code as AdminCallbackFailure];
}

export function adminProviderFailure(hash: string, search: string, hasIdToken: boolean): AdminCallbackFailure | null {
  const error = new URLSearchParams(hash.replace(/^#/, "")).get("error")
    ?? new URLSearchParams(search).get("error");
  if (error === "access_denied") return "canceled";
  if (error) return "provider";
  return hasIdToken ? null : "missing_token";
}
