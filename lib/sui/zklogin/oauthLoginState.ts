// FILE: lib/sui/zklogin/oauthLoginState.ts
// Signed, single-use OAuth state for zkLogin login mode binding (server-only trust).

import { randomBytes } from "crypto";
import { errors, SignJWT, jwtVerify } from "jose";
import type { ZkLoginLoginMode } from "./audienceCohorts";
import { normalizeHolderContinuePath } from "@/lib/auth/holderContinuePath";

export const ZKLOGIN_OAUTH_STATE_COOKIE = "abraxas_zklogin_oauth_state";
export const ZKLOGIN_OAUTH_STATE_TYP = "zklogin_oauth_state";
export const ZKLOGIN_OAUTH_STATE_TTL_SEC = 10 * 60;

export const ZKLOGIN_SIGN_IN_EXPIRED_MESSAGE =
  "Sign-in expired—please try again";

type ConsumeFailureReason =
  | "missing"
  | "tampered"
  | "expired"
  | "replayed"
  | "cookie_mismatch"
  | "misconfigured"
  | "store_unavailable";

export type MintZkLoginOAuthStateResult = {
  oauthState: string;
  jti: string;
};

export type ConsumeZkLoginOAuthStateResult =
  | { ok: true; mode: ZkLoginLoginMode; jti: string; continue_path?: string | null }
  | { ok: false; reason: ConsumeFailureReason };

function stateSecret(): Uint8Array | null {
  const raw =
    process.env.ABRAXAS_BROWSER_SESSION_SECRET?.trim()
    ?? process.env.ABRAXAS_SIGNING_KEY?.trim();
  if (!raw) return null;
  return new TextEncoder().encode(raw);
}

function parseLoginMode(raw: unknown): ZkLoginLoginMode {
  return raw === "legacy_recovery" ? "legacy_recovery" : "canonical";
}

export function resetZkLoginOAuthStateForTests(): void {
  // OAuth state is stateless; JTI replay store reset lives in oauthJtiReplayStore tests.
}

export async function mintZkLoginOAuthState(
  modeInput: unknown,
  continuePathInput?: unknown,
): Promise<MintZkLoginOAuthStateResult | null> {
  const continuePath = normalizeHolderContinuePath(
    typeof continuePathInput === "string" ? continuePathInput : null,
  );
  const secret = stateSecret();
  if (!secret) return null;

  const mode = parseLoginMode(modeInput);
  const jti = randomBytes(24).toString("base64url");

  const oauthState = await new SignJWT({
    typ: ZKLOGIN_OAUTH_STATE_TYP,
    mode,
    jti,
    ...(continuePath ? { continue_path: continuePath } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setJti(jti)
    .setIssuedAt()
    .setExpirationTime(`${ZKLOGIN_OAUTH_STATE_TTL_SEC}s`)
    .sign(secret);

  return { oauthState, jti };
}

export async function consumeZkLoginOAuthState(
  oauthState: string | null | undefined,
  cookieJti: string | null | undefined,
): Promise<ConsumeZkLoginOAuthStateResult> {
  const secret = stateSecret();
  if (!secret) return { ok: false, reason: "misconfigured" };

  const token = oauthState?.trim();
  if (!token) return { ok: false, reason: "missing" };

  const verifier = cookieJti?.trim();
  if (!verifier) return { ok: false, reason: "cookie_mismatch" };

  // Reject alternate encodings of the same signature bytes before consuming the state.
  const segments = token.split(".");
  const signature = segments[2];
  if (segments.length !== 3 || !signature || Buffer.from(signature, "base64url").toString("base64url") !== signature) {
    return { ok: false, reason: "tampered" };
  }

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(token, secret, { algorithms: ["HS256"] });
    payload = verified.payload as Record<string, unknown>;
  } catch (e) {
    if (e instanceof errors.JWTExpired) {
      return { ok: false, reason: "expired" };
    }
    return { ok: false, reason: "tampered" };
  }

  if (payload.typ !== ZKLOGIN_OAUTH_STATE_TYP) {
    return { ok: false, reason: "tampered" };
  }

  const jti = typeof payload.jti === "string" ? payload.jti : null;
  const mode = payload.mode === "legacy_recovery" ? "legacy_recovery" : payload.mode === "canonical" ? "canonical" : null;

  if (!jti || !mode) return { ok: false, reason: "tampered" };
  if (jti !== verifier) return { ok: false, reason: "cookie_mismatch" };

  const exp = payload.exp;
  const expiresAtIso = typeof exp === "number"
    ? new Date(exp * 1000).toISOString()
    : new Date(Date.now() + ZKLOGIN_OAUTH_STATE_TTL_SEC * 1000).toISOString();

  const { consumeZkLoginOAuthJti } = await import("./oauthJtiReplayStore");
  const consumed = await consumeZkLoginOAuthJti({ jti, expiresAtIso });
  if (!consumed.ok) {
    if (consumed.reason === "replayed") {
      return { ok: false, reason: "replayed" };
    }
    return { ok: false, reason: "store_unavailable" };
  }

  const continuePathRaw = payload.continue_path;
  const continue_path =
    typeof continuePathRaw === "string"
      ? normalizeHolderContinuePath(continuePathRaw)
      : null;

  return { ok: true, mode, jti, continue_path: continue_path ?? null };
}

export function parseOAuthStateFromCallbackHash(hash: string): string | null {
  if (!hash.startsWith("#")) return null;
  const params = new URLSearchParams(hash.slice(1));
  const state = params.get("state");
  return state?.trim() || null;
}

export function attachZkLoginOAuthStateCookie(
  res: { cookies: { set: (name: string, value: string, options: Record<string, unknown>) => void } },
  jti: string,
): void {
  res.cookies.set(ZKLOGIN_OAUTH_STATE_COOKIE, jti, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ZKLOGIN_OAUTH_STATE_TTL_SEC,
  });
}

export function clearZkLoginOAuthStateCookie(
  res: { cookies: { set: (name: string, value: string, options: Record<string, unknown>) => void } },
): void {
  res.cookies.set(ZKLOGIN_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
