# Superteam CoinGecko — two distinct Abraxas submissions

Branch base: Abraxas `codex/token-trust-check-preview` @ `f7205610` (Token Trust Check + CoinGecko Pro already integrated).

| Track | Product journey | Branch | Reuses |
|-------|-----------------|--------|--------|
| **Consumer Apps** | Web `/token-trust-check` — select mint → assess → verify unsigned evidence | `hackathon/coingecko-consumer-ttc` | CoinGecko Pro, Solana RPC, canonical digests, policy v1 |
| **Seeker Mobile Apps** | Native Android + `/seeker/token-trust` wallet-signed acknowledgment of the **same** assessment API | `hackathon/seeker-mobile` | Same `/api/token-trust-check/assess` — different UX and signing surface |

## What is already verified in-repo

- CoinGecko Solana contract lookup (`lib/tokenTrustCheck/coingeckoIntegration.ts`)
- Solana mint inspection + (consumer branch) holder concentration via `getTokenLargestAccounts`
- Canonical evidence digests v1/v2 + client integrity check
- Explicit **Assessment Unsigned** until issuer-authorized receipt issuance
- Feature gated by env; Production/Demo left untouched by hackathon branches

## Distinct journeys (do not submit the same feature twice)

1. **Consumer:** market context, liquidity proxy, concentration, provenance-labeled findings, independent digest verification — no wallet signature required.  
2. **Seeker:** connect Solana wallet → run assessment → **sign** a message binding wallet pubkey + evidence digest — mobile-native path documented under `apps/seeker-android/`.

## Explicit non-goals

- No duplicate CoinGecko API client  
- No experimental post-quantum / Continuity issuance changes  
- No fabricating signed receipts  
- No Production/Demo flag flips without founder authorization  
