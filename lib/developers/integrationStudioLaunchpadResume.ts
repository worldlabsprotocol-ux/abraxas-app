// FILE: lib/developers/integrationStudioLaunchpadResume.ts
// Client resume hints for Integration Studio ↔ Launchpad partner console session.

export const BEGINNER_CHOICE_STORAGE_KEY = "abraxas_beginner_integration_choice_v1";

export type BeginnerChoicePersisted = {
  choice?: string;
  appId?: string;
};

export function readPersistedBeginnerApplicationId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(
      window.sessionStorage.getItem(BEGINNER_CHOICE_STORAGE_KEY) ?? "null",
    ) as BeginnerChoicePersisted | null;
    const appId = saved?.appId?.trim();
    return appId || null;
  } catch {
    return null;
  }
}

/** Prefer explicit in-memory ids, then sessionStorage, for Launchpad operator session restore. */
export function resolveStudioResumeApplicationId(input: {
  createdApplicationId?: string | null;
  urlApplicationId?: string | null;
  beginnerSelectedApplicationId?: string | null;
  resumeApplicationId?: string | null;
}): string | null {
  const candidates = [
    input.createdApplicationId,
    input.urlApplicationId,
    input.beginnerSelectedApplicationId,
    readPersistedBeginnerApplicationId(),
    input.resumeApplicationId,
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed) return trimmed;
  }
  return null;
}

export async function nativeAccountSessionAuthenticated(): Promise<boolean> {
  try {
    const res = await fetch("/api/auth/native/session", {
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { authenticated?: boolean };
    return Boolean(data.authenticated);
  } catch {
    return false;
  }
}