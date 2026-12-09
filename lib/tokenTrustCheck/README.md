# Token Trust Check contract

The native API applies `token-trust-policy-v1` through `buildTokenAssessment`. Provider adapters supply the normalized CoinGecko snapshot and finalized Solana observation. Request quotas and provider retrieval stay outside assessment and verification.

| Digest schema | Portable envelope | Committed payload |
| --- | --- | --- |
| `token_trust_assessment_v1` | `1.0.0` | Legacy market fields and optional decoded Solana observation. Existing digests remain verifiable. |
| `token_trust_assessment_v2` | `2.0.0` | One entry with the exact CoinGecko Solana contract, market observations and all policy inputs, finalized Solana state with mainnet genesis hash and observation time, and the complete policy result. |

The v2 digest is SHA-256 of the existing domain prefix followed by the canonical JSON object containing `schema` and `entries`. Object keys are sorted, array order is retained, and the encoding is UTF-8. The policy result includes its version, decision, quality, summary, display label, findings, and limitations. Market numbers in findings use an explicit locale. `price_retrieved_at` is the accepted provider last-updated timestamp and `observation_timestamp` is when the application captured the market response. Envelope export and hash-computation timestamps are transport metadata.

The test vectors pin v1 behavior to standalone commit `8a2ef6367a30f529f9769c80bed326bc946ec37d`. Native accepts the legacy digest and emits v2 for new assessments. The deployed standalone continues to emit and verify v1 and can adopt this contract at build time without a runtime dependency on native Abraxas.

For sandbox issuance, register the application to a named sandbox tenant, approve a policy version limited to token identity and evidence quality, and authorize an existing issuer for that application and policy. The operator must validate the v2 snapshot and independently recompute its digest and policy outcome, then finalize the canonical snapshot as an immutable evidence fact. Bind the fact's immutable reference through the existing v1.1 evidence finalization and receipt commitment. Use Authority to authenticate the registered issuer and application and Continuity to establish current signed status. Enforce issuance and expiry and the authorized workflow's replay and idempotency controls.

The independent verifier must check the expected evidence digest, application, policy, pinned issuer authority, and current signed status. Until those checks pass for a genuine receipt, the product displays **Assessment Unsigned**.

## Market context and provenance (hackathon consumer branch)

Complete v2 entries may also bind:

- `price_change_24h_pct` and `volume_to_market_cap_ratio` from CoinGecko `market_data`
- `onchain.holder_concentration` from Solana `getTokenLargestAccounts` (top-10 share of supply)

Findings are labeled `[Market]` or `[On-chain]`. Liquidity uses a volume/market-cap **proxy** and is disclosed as not order-book depth. Policy conclusions remain uncertain where data is missing; wallet signatures on the Seeker journey do not become issuer receipts.
