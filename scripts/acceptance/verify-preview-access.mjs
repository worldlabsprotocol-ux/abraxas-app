/** Verify the deployment before asking Vercel to seed the browser cookie. */
export async function verifyPreviewAccess({ client, identityUrl, bypass, matches }) {
  const headers = { "x-vercel-protection-bypass": bypass };
  const probe = await client.get(identityUrl, { maxRedirects: 0, headers });
  if (!probe.ok()) return { code: "header_probe_http", status: probe.status() };

  const identity = await probe.json().catch(() => null);
  if (!identity || !matches(identity)) return { code: "deployment_identity_mismatch" };

  // Vercel sends Set-Cookie on a redirect. Playwright records the cookie
  // without following the redirect or sending the bypass header elsewhere.
  const seed = await client.get(identityUrl, {
    maxRedirects: 0,
    headers: { ...headers, "x-vercel-set-bypass-cookie": "true" },
  });
  if (!seed.ok() && ![301, 302, 303, 307, 308].includes(seed.status())) {
    return { code: "cookie_seed_http", status: seed.status() };
  }

  const state = await client.storageState();
  const hostname = new URL(identityUrl).hostname;
  const cookies = state.cookies.filter(cookie =>
    ["__vercel_bypass", "_vercel_jwt"].includes(cookie.name)
      && cookie.domain === hostname && cookie.httpOnly && cookie.secure);
  if (cookies.length !== 1) return { code: "secure_host_cookie_missing" };

  // Return only the approved cookie for verification in a fresh request context.
  return { code: "ok", state: { cookies, origins: [] } };
}
