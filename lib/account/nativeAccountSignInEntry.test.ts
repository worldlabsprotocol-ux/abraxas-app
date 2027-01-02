// FILE: lib/account/nativeAccountSignInEntry.test.ts
/** @vitest-environment jsdom */

import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  NATIVE_ACCOUNT_SIGN_IN_OPEN_EVENT,
  NATIVE_ACCOUNT_SIGN_IN_SECTION_ID,
  nativeAccountApplicationsHref,
  beginNativeAccountSignInJourney,
} from "./nativeAccountSignInEntry";

describe("nativeAccountSignInEntry", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="${NATIVE_ACCOUNT_SIGN_IN_SECTION_ID}"></div>`;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds applications hash href", () => {
    expect(nativeAccountApplicationsHref()).toBe(`/account/applications#${NATIVE_ACCOUNT_SIGN_IN_SECTION_ID}`);
  });

  it("keeps the approved organization return destination on the sign-in link", () => {
    expect(nativeAccountApplicationsHref("organizations")).toBe(`/account/applications?return_to=organizations#${NATIVE_ACCOUNT_SIGN_IN_SECTION_ID}`);
  });

  it("dispatches open event when beginning journey", () => {
    const handler = vi.fn();
    window.addEventListener(NATIVE_ACCOUNT_SIGN_IN_OPEN_EVENT, handler);
    const scrollIntoView = vi.fn();
    const el = document.getElementById(NATIVE_ACCOUNT_SIGN_IN_SECTION_ID);
    expect(el).toBeTruthy();
    el!.scrollIntoView = scrollIntoView;

    beginNativeAccountSignInJourney({ reason: "operator_launchpad" });

    expect(scrollIntoView).toHaveBeenCalled();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].detail).toEqual({ reason: "operator_launchpad" });
  });
});