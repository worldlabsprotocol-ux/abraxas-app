# Superteam CoinGecko — Consumer Apps track (this branch)

**Branch:** `hackathon/coingecko-consumer-ttc`  
**Base:** current `origin/main` (includes Token Trust Check + later Abraxas security merges)  
**Sibling:** `hackathon/seeker-mobile` (Seeker Mobile Apps — do not submit this branch for Seeker)

| Track | Journey on this branch |
|-------|-------------------------|
| **Consumer Apps** | `/token-trust-check` — select mint → CoinGecko+Solana assess → provenance-labeled review → unsigned evidence verify |
| Seeker | **Not on this branch** — see `hackathon/seeker-mobile` |

## Included here

- CoinGecko Pro contract lookup (existing) + 24h change / volume-mcap liquidity proxy  
- Solana RPC mint facts + top-10 holder concentration  
- Canonical digests v1 (historical) / v2 (complete entry; digests refresh when entry fields change)  
- **Assessment Unsigned** until issuer-authorized receipt  
- Preview activation checklist (no Production/Demo flag changes)

## Explicit non-goals

- No native Seeker APK on this branch  
- No duplicate CoinGecko client  
- No Production/Demo / merge / deploy without separate authorization  
