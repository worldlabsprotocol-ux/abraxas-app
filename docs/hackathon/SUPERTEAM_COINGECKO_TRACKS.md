# Superteam CoinGecko — Seeker Mobile Apps track (this branch)

**Branch:** `hackathon/seeker-mobile`  
**Base:** current `origin/main` + Token Trust Check market/concentration/provenance work  
**Sibling:** `hackathon/coingecko-consumer-ttc` (Consumer Apps — submit separately)

| Surface | Status on this branch |
|---------|------------------------|
| Shared assessment API `/api/token-trust-check/assess` | Reused (CoinGecko Pro + Solana RPC + digests) |
| Interim web harness `/seeker/token-trust` | Wallet connect + digest acknowledgment signing for API/dev testing |
| **Native Android APK + Solana Mobile Wallet Adapter** | **Not complete** — scaffold only under `apps/seeker-android/` |

## Hard rule for submission language

Do **not** describe the web harness as a completed native Seeker app. The Seeker track requires an installable Android application with real MWA wallet connection, signing, and device-tested behavior.

## What is preserved

- **Assessment Unsigned** until issuer-authorized receipt  
- Evidence provenance labels (`[On-chain]` / `[Market]`)  
- No CoinGecko keys in the Android tree  
- Production/Demo flags untouched  

## Next implementation (authorized Preview URL required)

1. Gradle app with Solana Mobile Stack / MWA  
2. Call Preview assess API  
3. `signMessages` for `abraxas:seeker-token-trust:v1`  
4. Device evidence (screenshots / video)  
