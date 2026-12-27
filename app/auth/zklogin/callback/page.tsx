"use client";
// FILE: app/auth/zklogin/callback/page.tsx
// OAuth returns here with #id_token=.... complete zkLogin and resume partner verify when saved.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { logAuthEvent, toAuthErrorCode } from "@/lib/sui/zklogin/authDebug";
import {
  buildPassportRecoveryQuery,
  ZkLoginSignInRecoveryError,
} from "@/lib/sui/zklogin/signInRecovery";
import { clearLoginInFlight } from "@/lib/sui/zklogin/loginInFlight";
import {
  completePartnerVerifyOAuthCallback,
  PartnerVerifyOAuthCallbackError,
} from "@/lib/partner/partnerVerifyOAuthCallback";
import { ADMIN_SIGN_IN_ATTEMPT_KEY, normalizeAdminContinuePath } from "@/lib/auth/holderContinuePath";
import { parseIdTokenFromCallbackHash } from "@/lib/sui/zklogin/session";
import { adminProviderFailure, type AdminCallbackFailure } from "@/lib/admin/adminOAuthCallbackFailure";
import { AuthStatusPanel } from "@/components/auth/AuthStatusPanel";

export default function ZkLoginCallbackPage() {
  const router = useRouter();
  const [status, setStatus] = useState<"working" | "error">("working");
  const [errorMsg, setErrorMsg] = useState("");
  const finishedRef = useRef(false);

  useEffect(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;

    async function finish() {
      let adminRetryPath: string | null = null;
      try {
        adminRetryPath = normalizeAdminContinuePath(sessionStorage.getItem(ADMIN_SIGN_IN_ATTEMPT_KEY));
        sessionStorage.removeItem(ADMIN_SIGN_IN_ATTEMPT_KEY);
      } catch { /* Tab storage is only used for retry navigation. */ }
      let failure: AdminCallbackFailure = "retry";
      try {
        const { hash, search } = window.location;
        if (adminRetryPath) {
          const providerFailure = adminProviderFailure(hash, search, Boolean(parseIdTokenFromCallbackHash(hash)));
          if (providerFailure) {
            failure = providerFailure;
            throw new Error("Admin OAuth response was incomplete");
          }
        }
        const { redirectPath } = await completePartnerVerifyOAuthCallback(hash, (stage) => { failure = stage; });
        router.replace(redirectPath);
      } catch (err) {
        clearLoginInFlight();
        if (adminRetryPath) {
          const separator = adminRetryPath.includes("?") ? "&" : "?";
          router.replace(adminRetryPath + separator + "admin_sign_in=" + failure);
          return;
        }
        if (err instanceof ZkLoginSignInRecoveryError) {
          const message = err.message;
          logAuthEvent("oauth_callback_error", { errorCode: "recovery_required" });
          router.replace(`/passport?${buildPassportRecoveryQuery({
            message,
            suggestedMode: err.suggestedMode,
            createdAt: new Date().toISOString(),
          })}`);
          return;
        }

        const message = err instanceof PartnerVerifyOAuthCallbackError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Sign-in failed";
        logAuthEvent("oauth_callback_error", {
          errorCode: err instanceof PartnerVerifyOAuthCallbackError
            ? "callback_failed"
            : toAuthErrorCode(message, "callback_failed"),
        });
        setStatus("error");
        setErrorMsg(message);
        router.replace(`/passport?sign_in_error=${encodeURIComponent(message)}`);
      }
    }
    void finish();
  }, [router]);

  if (status === "working") {
    return (
      <AuthStatusPanel
        status="loading"
        title="Signing you in"
        description="Securing your session and preparing verification."
      />
    );
  }

  return (
    <AuthStatusPanel
      status="error"
      title="Sign in incomplete"
      errorMessage={errorMsg}
      actionLabel="Back to Passport"
    />
  );
}
