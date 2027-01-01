import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import {
  consumeZkLoginOAuthState,
  mintZkLoginOAuthState,
  resetZkLoginOAuthStateForTests,
  ZKLOGIN_OAUTH_STATE_TYP,
} from "./oauthLoginState";
import { resetZkLoginOAuthJtiReplayStoreForTests } from "./oauthJtiReplayStore";

describe("oauthLoginState security", () => {
  const env = { ...process.env };

  beforeEach(() => {
    resetZkLoginOAuthStateForTests();
    resetZkLoginOAuthJtiReplayStoreForTests();
    process.env.ABRAXAS_BROWSER_SESSION_SECRET = "test-browser-session-secret-value";
  });

  afterEach(() => {
    process.env = { ...env };
    resetZkLoginOAuthStateForTests();
    resetZkLoginOAuthJtiReplayStoreForTests();
  });

  it("mints cryptographically random unique state values per attempt", async () => {
    const first = await mintZkLoginOAuthState("canonical");
    const second = await mintZkLoginOAuthState("canonical");
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first!.oauthState).not.toBe(second!.oauthState);
    expect(first!.jti).not.toBe(second!.jti);
  });

  it("binds canonical mode to signed state", async () => {
    const minted = await mintZkLoginOAuthState("canonical");
    expect(minted).not.toBeNull();
    const consumed = await consumeZkLoginOAuthState(minted!.oauthState, minted!.jti);
    expect(consumed).toEqual({ ok: true, mode: "canonical", jti: minted!.jti, continue_path: null });
  });

  it("binds legacy_recovery mode to signed state", async () => {
    const minted = await mintZkLoginOAuthState("legacy_recovery");
    expect(minted).not.toBeNull();
    const consumed = await consumeZkLoginOAuthState(minted!.oauthState, minted!.jti);
    expect(consumed).toEqual({ ok: true, mode: "legacy_recovery", jti: minted!.jti, continue_path: null });
  });

  it("rejects tampered state", async () => {
    const minted = await mintZkLoginOAuthState("canonical");
    const [header, payload, signature] = minted!.oauthState.split(".");
    const bytes = Buffer.from(signature, "base64url");
    bytes[0] ^= 1;
    const tampered = [header, payload, bytes.toString("base64url")].join(".");
    const consumed = await consumeZkLoginOAuthState(tampered, minted!.jti);
    expect(consumed.ok).toBe(false);
    if (!consumed.ok) expect(consumed.reason).toBe("tampered");
  });

  it("rejects a noncanonical signature encoding without consuming the original state", async () => {
    const minted = await mintZkLoginOAuthState("canonical");
    const [header, payload, signature] = minted!.oauthState.split(".");
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const lastIndex = alphabet.indexOf(signature.slice(-1));
    expect(lastIndex % 4).toBe(0);
    const alias = signature.slice(0, -1) + alphabet[lastIndex + 1];
    expect(Buffer.from(alias, "base64url")).toEqual(Buffer.from(signature, "base64url"));

    const consumed = await consumeZkLoginOAuthState([header, payload, alias].join("."), minted!.jti);
    expect(consumed).toEqual({ ok: false, reason: "tampered" });
    expect((await consumeZkLoginOAuthState(minted!.oauthState, minted!.jti)).ok).toBe(true);
    expect(await consumeZkLoginOAuthState(minted!.oauthState, minted!.jti)).toEqual({
      ok: false,
      reason: "replayed",
    });
  });

  it("rejects replayed state (single-use)", async () => {
    const minted = await mintZkLoginOAuthState("canonical");
    const first = await consumeZkLoginOAuthState(minted!.oauthState, minted!.jti);
    const second = await consumeZkLoginOAuthState(minted!.oauthState, minted!.jti);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.reason).toBe("replayed");
  });

  it("50 concurrent consumes against same JTI: exactly one succeeds", async () => {
    const minted = await mintZkLoginOAuthState("canonical");
    const results = await Promise.all(
      Array.from({ length: 50 }, () => consumeZkLoginOAuthState(minted!.oauthState, minted!.jti)),
    );
    const successes = results.filter((row) => row.ok);
    const replays = results.filter((row) => !row.ok && row.reason === "replayed");
    expect(successes).toHaveLength(1);
    expect(replays).toHaveLength(49);
  });

  it("rejects expired state", async () => {
    const secret = new TextEncoder().encode(process.env.ABRAXAS_BROWSER_SESSION_SECRET);
    const jti = "expired-jti-test-value";
    const nowSec = Math.floor(Date.now() / 1000);
    const expired = await new SignJWT({
      typ: ZKLOGIN_OAUTH_STATE_TYP,
      mode: "canonical",
      jti,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setJti(jti)
      .setIssuedAt(nowSec - 120)
      .setExpirationTime(nowSec - 60)
      .sign(secret);

    const consumed = await consumeZkLoginOAuthState(expired, jti);
    expect(consumed.ok).toBe(false);
    if (!consumed.ok) expect(consumed.reason).toBe("expired");
  });

  it("rejects cookie mismatch", async () => {
    const minted = await mintZkLoginOAuthState("canonical");
    const consumed = await consumeZkLoginOAuthState(minted!.oauthState, "wrong-jti");
    expect(consumed.ok).toBe(false);
    if (!consumed.ok) expect(consumed.reason).toBe("cookie_mismatch");
  });

  it("rejects missing state", async () => {
    const consumed = await consumeZkLoginOAuthState(null, "jti");
    expect(consumed.ok).toBe(false);
    if (!consumed.ok) expect(consumed.reason).toBe("missing");
  });
});
