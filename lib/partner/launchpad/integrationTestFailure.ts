import { formatLaunchpadPublicError, launchpadErrorFromResponse } from "./publicErrorMessages";

export type IntegrationTestFailurePresentation = {
  kind: "action_required" | "test_failed";
  headline: string;
  detail: string;
  actionLabel: string;
  refreshSession: boolean;
};

type PublicFailureBody = {
  code?: string;
  error?: string;
  retry_after_sec?: number;
};

const AUTHORITY_FAILURES: Record<string, { headline: string; detail: string }> = {
  institutional_authority_missing: {
    headline: "Sandbox app is not bound",
    detail: "This sandbox app is not bound to the trust-execution store, so the test was not run. An operator must bind this one application before it can continue.",
  },
  institutional_authority_conflict: {
    headline: "Sandbox authority conflicts",
    detail: "The trust-execution store names a different partner or policy than this sandbox app, so the test was not run.",
  },
  institutional_authority_stale: {
    headline: "Sandbox authority is stale",
    detail: "This sandbox app changed after its trust-execution binding, so the test was not run.",
  },
  institutional_authority_mismatch: {
    headline: "Sandbox authority does not match",
    detail: "This sandbox app's status or identity does not match its trust-execution binding, so the test was not run.",
  },
  institutional_authority_store_unavailable: {
    headline: "Trust-execution store unavailable",
    detail:
      "Abraxas could not reach the Production trust-execution database to bind your sandbox app, so creation did not finish. An authorized operator must restore sovereign PostgreSQL connectivity and schema migrations on this deployment before first-time provisioning can continue.",
  },
};

export function presentIntegrationTestFailure(
  status: number,
  body: PublicFailureBody,
): IntegrationTestFailurePresentation {
  const authority = body.code ? AUTHORITY_FAILURES[body.code] : undefined;
  if (authority) {
    return {
      kind: "action_required",
      headline: authority.headline,
      detail: authority.detail,
      actionLabel: "",
      refreshSession: false,
    };
  }

  if (status === 401 || status === 403) {
    return {
      kind: "action_required",
      headline: "Sign-in required",
      detail: "Your test app session ended. Sign in again before running the test.",
      actionLabel: "Resume sign-in",
      refreshSession: true,
    };
  }

  // Production #940 returned the reason in `error` and `launchpad_not_configured` in `code`.
  const storeUnavailable = body.code === "scoped_challenge_store_unavailable"
    || (body.code === "launchpad_not_configured" && body.error === "scoped_challenge_store_unavailable");
  if (storeUnavailable) {
    return {
      kind: "action_required",
      headline: "Authorization service is not configured",
      detail: "Abraxas could not store and consume this one-time authorization safely, so the test was not executed. An authorized operator must restore the Production trust-execution store before this action can continue.",
      actionLabel: "",
      refreshSession: false,
    };
  }

  if (body.code === "launchpad_receipt_persistence_unavailable") {
    return {
      kind: "action_required",
      headline: "Sandbox receipt store unavailable",
      detail:
        "This demo cannot write an authoritative sandbox receipt because sovereign Launchpad persistence is not configured. No test was run. An authorized operator must restore the demo trust store before issuance can continue.",
      actionLabel: "",
      refreshSession: false,
    };
  }

  if (body.code === "launchpad_signing_unavailable") {
    return {
      kind: "action_required",
      headline: "Sandbox receipt signing unavailable",
      detail:
        "Abraxas could not sign the verifiable sandbox receipt with the authorized issuer key, so no test was run. Check again after demo signing configuration is restored.",
      actionLabel: "Check again",
      refreshSession: false,
    };
  }

  if (body.code === "launchpad_return_url_rejected") {
    return {
      kind: "action_required",
      headline: "Callback URL needs attention",
      detail: launchpadErrorFromResponse(body, "The callback URL is not approved for this test app."),
      actionLabel: "Try test again",
      refreshSession: false,
    };
  }

  if (body.code === "launchpad_rate_limited" || body.code === "sandbox_rate_limited" || status === 429) {
    return {
      kind: "action_required",
      headline: "Wait before retrying",
      detail: formatLaunchpadPublicError(body.code, undefined, { retryAfterSec: body.retry_after_sec }),
      actionLabel: "Try test again",
      refreshSession: false,
    };
  }

  if (body.code === "launchpad_application_not_found" || status === 404) {
    return {
      kind: "action_required",
      headline: "Test app unavailable",
      detail: "This sandbox app is missing or no longer available. Return to the previous step and create or select a test app.",
      actionLabel: "Check again",
      refreshSession: false,
    };
  }

  return {
    kind: "test_failed",
    headline: "Test could not complete",
    detail: launchpadErrorFromResponse(body, "Abraxas could not complete the test. Try again, and contact support if it continues."),
    actionLabel: "Try test again",
    refreshSession: false,
  };
}

