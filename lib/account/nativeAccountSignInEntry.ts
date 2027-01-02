// FILE: lib/account/nativeAccountSignInEntry.ts

export const NATIVE_ACCOUNT_SIGN_IN_SECTION_ID = "abraxas-native-account-sign-in" as const;

export const NATIVE_ACCOUNT_SIGN_IN_OPEN_EVENT = "abraxas:open-native-account-sign-in" as const;

export type NativeAccountSignInOpenReason = "operator_launchpad" | "page_hash";

export type NativeAccountSignInOpenDetail = {
  reason?: NativeAccountSignInOpenReason;
};

export function nativeAccountApplicationsHref(returnTo?: "organizations"): string {
  const query = returnTo ? "?return_to=organizations" : "";
  return `/account/applications${query}#${NATIVE_ACCOUNT_SIGN_IN_SECTION_ID}`;
}

export function scrollToNativeAccountSignInSection(): void {
  if (typeof document === "undefined") return;
  document.getElementById(NATIVE_ACCOUNT_SIGN_IN_SECTION_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

export function dispatchOpenNativeAccountSignIn(detail?: NativeAccountSignInOpenDetail): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(NATIVE_ACCOUNT_SIGN_IN_OPEN_EVENT, { detail }));
}

/** Operator recovery: focus account sign-in with dialog — not a same-page reload loop. */
export function beginNativeAccountSignInJourney(detail?: NativeAccountSignInOpenDetail): void {
  scrollToNativeAccountSignInSection();
  dispatchOpenNativeAccountSignIn(detail);
}