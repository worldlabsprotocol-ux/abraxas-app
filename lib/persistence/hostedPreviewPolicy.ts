/** Hosted non-Production deployments are UI previews, with no operational database access. */
export function blocksHostedPreviewPersistence(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const target = env.VERCEL_ENV?.trim();
  return (env.VERCEL?.trim() === "1" && target !== "production") ||
    (target === "preview" && env.NODE_ENV === "production");
}
