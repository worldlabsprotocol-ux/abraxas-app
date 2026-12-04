export const TOKEN_ASSESSMENT_EVIDENCE_SCHEMA = "token_trust_assessment_v1";
export const EVIDENCE_COMMITMENT_DOMAIN = "abraxas:evidence_commitment:v1";

export function evidenceDigestInput(entries: readonly { token_mint: string; coingecko_id: string | null }[]) {
  const sorted = [...entries].sort((a, b) =>
    a.token_mint.localeCompare(b.token_mint) || (a.coingecko_id ?? "").localeCompare(b.coingecko_id ?? ""),
  );
  return EVIDENCE_COMMITMENT_DOMAIN + JSON.stringify(
    { schema: TOKEN_ASSESSMENT_EVIDENCE_SCHEMA, entries: sorted },
    (_, value) => value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value,
  );
}
