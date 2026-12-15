import type { PortableTokenEvidence, CompleteTokenEvidenceEntry } from "./canonicalEvidence";
import { evidenceDigestInput, COMPLETE_TOKEN_ASSESSMENT_EVIDENCE_SCHEMA as SCHEMA } from "./evidenceDigestInput";

async function verifyCommitment(bundle: Bundle, expectedDigest?: string) {
  const commitment = bundle.evidence_commitment;
  if (commitment.entry_count !== 1 || commitment.entries?.length !== 1 || bundle.evidence_manifest?.length !== 1 ||
      (expectedDigest !== undefined && expectedDigest !== commitment.digest)) return false;
  const input = evidenceDigestInput(bundle.evidence_manifest, SCHEMA);
  if (input !== evidenceDigestInput(commitment.entries, SCHEMA)) return false;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("") === commitment.digest;
}

const LEGACY_RULES = "abraxas-trade-edge-v1";
export const RULES = "abraxas-trade-edge-v1.1";
export type Bundle = PortableTokenEvidence<CompleteTokenEvidenceEntry>;
type Onchain = CompleteTokenEvidenceEntry["onchain"] & { holder_concentration?: { source: string; accounts_observed: number; top10_share_of_supply: number | null } };
export type Packet = { rule_version: string; evaluated_at: string; baseline: Bundle; current: Bundle };
const address = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const owners: Readonly<Record<string, string>> = { "SPL Token": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "Token-2022": "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb" } as const;

export async function snapshot(bundle: Bundle, mint: string, expectedDigest?: string) {
  const entry = bundle?.evidence_manifest?.[0];
  const o = entry?.onchain as Onchain | undefined;
  if (bundle?.schema_version !== "2.0.0" || bundle.evidence_commitment?.schema !== "token_trust_assessment_v2" ||
      bundle.network !== "mainnet" || bundle.mint_address !== mint || !address.test(mint) ||
      !(await verifyCommitment(bundle, expectedDigest)) ||
      entry.token_mint !== mint || entry.network !== "mainnet" || !o || o.address !== mint ||
      o.network !== "mainnet" || o.commitment !== "finalized" || o.source !== "solana_rpc" ||
      o.genesis_hash !== "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d" ||
      !Object.hasOwn(owners, o.program) || owners[o.program] !== o.owner || !Number.isSafeInteger(o.slot) || o.slot < 0 ||
      !Number.isInteger(o.decimals) || o.decimals < 0 || o.decimals > 255 ||
      !/^(0|[1-9][0-9]{0,19})$/.test(o.supply_base_units) || BigInt(o.supply_base_units) > BigInt("18446744073709551615") ||
      ![o.mint_authority, o.freeze_authority].every(value => value === null || (typeof value === "string" && address.test(value)))) {
    throw Error("A snapshot is invalid or incompatible");
  }
  return o;
}

function holderUnits(o: Awaited<ReturnType<typeof snapshot>>) {
  const h = o.holder_concentration, value = h?.top10_share_of_supply;
  return h?.source === "solana_rpc" && h.accounts_observed === 10 &&
    typeof value === "number" && value >= 0 && value <= 1 ? Math.round(value * 1_000_000) : null;
}

// Compare decimal source values without binary rounding at the one-point threshold.
function concentrationUnits(value: number) {
  const [mantissa, exponent = "0"] = value.toString().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return BigInt(whole + fraction + "0".repeat(340 + Number(exponent) - fraction.length));
}

function materialConcentrationChange(before: number, after: number) {
  const difference = concentrationUnits(after) - concentrationUnits(before);
  const threshold = BigInt("1" + "0".repeat(338));
  return difference <= -threshold || difference >= threshold;
}

function epochNanoseconds(value: string) {
  const match = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.(\d{1,9}))?Z$/.exec(value);
  if (!match) throw Error("Expected a UTC observation timestamp");
  const millis = Date.parse(value);
  if (!Number.isFinite(millis) || new Date(millis).toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw Error("Invalid observation timestamp");
  }
  const remainder = (match[1] ?? "").padEnd(9, "0").slice(3);
  return BigInt(millis) * BigInt(1_000_000) + BigInt(remainder);
}

export async function freshSnapshot(bundle: Bundle, mint: string, expectedDigest: string, now = Date.now()) {
  const observation = await snapshot(bundle, mint, expectedDigest);
  const age = BigInt(now) * BigInt(1_000_000) - epochNanoseconds(observation.observed_at);
  // The receiving clock has millisecond precision while observations can have nanosecond precision.
  if (age <= -BigInt(1_000_000) || age > BigInt(300_000_000_000)) {
    throw Error("The latest observation is outside the freshness window");
  }
  return observation;
}

export async function compareTradeEdge(packet: Packet) {
  if (packet.rule_version !== RULES && packet.rule_version !== LEGACY_RULES) throw Error("Unsupported comparison rule");
  const start = performance.now();
  const mint = packet.baseline.mint_address;
  const [a, b] = await Promise.all([snapshot(packet.baseline, mint), snapshot(packet.current, mint)]);
  const verifyMilliseconds = performance.now() - start;
  const before = Date.parse(a.observed_at), after = Date.parse(b.observed_at), checkedAt = Date.parse(packet.evaluated_at);
  const legacy = packet.rule_version === LEGACY_RULES;
  const invalidWindow = legacy ? after <= before || after > checkedAt || checkedAt - after > 300_000 : (() => {
    const earlier = epochNanoseconds(a.observed_at), later = epochNanoseconds(b.observed_at);
    const now = epochNanoseconds(packet.evaluated_at);
    return later <= earlier || later > now || now - later > BigInt(300_000_000_000);
  })();
  if (!Number.isFinite(before) || !Number.isFinite(after) || !Number.isFinite(checkedAt) ||
      a.owner !== b.owner || a.decimals !== b.decimals || b.slot <= a.slot ||
      invalidWindow) {
    throw Error("Couldn’t compare: freshness, order or measurement mismatch");
  }
  const changes: { rule: string; before: string | number | null; now: string | number | null }[] = [];
  function difference(rule: string, before: string | number | null, now: string | number | null) {
    if (before !== now) changes.push({ rule, before, now });
  }
  difference("mint-authority", a.mint_authority, b.mint_authority);
  difference("freeze-authority", a.freeze_authority, b.freeze_authority);
  difference("supply", a.supply_base_units, b.supply_base_units);
  const first = holderUnits(a), second = holderUnits(b);
  const coverage = first !== null && second !== null;
  if (coverage && (packet.rule_version === LEGACY_RULES
      ? Math.abs(second - first) >= 10_000
      : materialConcentrationChange(a.holder_concentration!.top10_share_of_supply!, b.holder_concentration!.top10_share_of_supply!))) {
    difference("top-ten-share-1pp",
      packet.rule_version === LEGACY_RULES ? first / 1_000_000 : a.holder_concentration!.top10_share_of_supply,
      packet.rule_version === LEGACY_RULES ? second / 1_000_000 : b.holder_concentration!.top10_share_of_supply);
  }
  return {
    ruleVersion: packet.rule_version,
    outcome: packet.rule_version === LEGACY_RULES
      ? (changes.length ? "Changed" : coverage ? "No verified change" : "Couldn’t compare")
      : (changes.length ? "Change detected" : "No verified change in checked fields"),
    mint, slots: [a.slot, b.slot], observations: [a.observed_at, b.observed_at],
    evaluatedAt: packet.evaluated_at, observationAgeMs: checkedAt - after, decimals: b.decimals, verifyMilliseconds,
    holderCoverage: coverage, unavailableChecks: coverage ? [] : ["Holder concentration"], changes, unsigned: true,
  };
}
