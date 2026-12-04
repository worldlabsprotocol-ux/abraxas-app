export const TOKEN_ASSESSMENT_EVIDENCE_SCHEMA = "token_trust_assessment_v1";
export const COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA = "token_trust_assessment_v2";
export const EVIDENCE_COMMITMENT_DOMAIN = "abraxas:evidence_commitment:v1";

export type TokenEvidenceSchema =
  | typeof TOKEN_ASSESSMENT_EVIDENCE_SCHEMA
  | typeof COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA;

export function canonicalEvidenceJson(input: unknown): string {
  return JSON.stringify(input,
    (_, value) => value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value,
  );
}

export function evidenceDigestInput(
  entries: readonly { token_mint: string; coingecko_id: string | null }[],
  schema: TokenEvidenceSchema = TOKEN_ASSESSMENT_EVIDENCE_SCHEMA,
) {
  if (schema === COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA) {
    // V2 defines one assessment of one mint. Its schema separates it from V1.
    if (entries.length !== 1) throw new Error("Expected one token assessment entry");
    return EVIDENCE_COMMITMENT_DOMAIN + canonicalEvidenceJson({ schema, entries });
  }
  if (schema !== TOKEN_ASSESSMENT_EVIDENCE_SCHEMA) throw new Error("Unknown token evidence schema");
  const sorted = [...entries].sort((a, b) =>
    a.token_mint.localeCompare(b.token_mint) || (a.coingecko_id ?? "").localeCompare(b.coingecko_id ?? ""),
  );
  return EVIDENCE_COMMITMENT_DOMAIN + canonicalEvidenceJson({ schema, entries: sorted });
}

export function tokenEvidenceEnvelopeVersion(schema: TokenEvidenceSchema) {
  switch (schema) {
    case TOKEN_ASSESSMENT_EVIDENCE_SCHEMA: return "1.0.0";
    case COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA: return "2.0.0";
    default: throw new Error("Unknown token evidence schema");
  }
}
