import "server-only";

import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import { BROWSER_SESSION_COOKIE, resolveBrowserSession } from "@/lib/auth/browserSession";
import { requirePersistenceAdmin } from "@/lib/persistence/admin";

export function workforceIdForGoogleSubject(subject: string): string {
  return "staff_" + createHash("sha256").update("abraxas:workforce:google:v1:" + subject).digest("hex");
}

export async function resolveWorkforceIdentity(req: NextRequest) {
  if (!req.cookies.get(BROWSER_SESSION_COOKIE)?.value) return null;
  const dedicatedSecret = process.env.ABRAXAS_BROWSER_SESSION_SECRET?.trim();
  if (!dedicatedSecret || dedicatedSecret.length < 32 || dedicatedSecret === process.env.ABRAXAS_SIGNING_KEY?.trim()) {
    throw new Error("workforce_session_unavailable");
  }
  const session = await resolveBrowserSession(req);
  if (session?.authMethod !== "oauth" || !session.suiAddress || !session.googleWorkforceId) return null;

  const { data, error } = await requirePersistenceAdmin().from("sui_zklogin_identities")
    .select("oauth_sub,email")
    .eq("provider", "google")
    .eq("sui_address", session.suiAddress)
    .maybeSingle();
  if (error) throw new Error("workforce_identity_unavailable");
  if (typeof data?.oauth_sub !== "string" || !data.oauth_sub.trim()) return null;
  const id = workforceIdForGoogleSubject(data.oauth_sub);
  if (id !== session.googleWorkforceId) return null;
  return { id, email: typeof data.email === "string" ? data.email : null };
}
