# Superteam CoinGecko — Seeker Mobile Apps track (this branch)

**Branch:** `hackathon/seeker-mobile`  
**Base:** current `origin/main` + Token Trust Check market/concentration/provenance work  
**Sibling:** `hackathon/coingecko-consumer-ttc` (Consumer Apps — submit separately)

| Surface | Status on this branch |
|---------|------------------------|
| Shared assessment API `/api/token-trust-check/assess` | Reused (CoinGecko Pro + Solana RPC + digests) |
| Interim web harness `/seeker/token-trust` | Dev-only; **not** the Seeker submission |
| **Native Android APK + Solana Mobile Wallet Adapter** | APK builds; MWA wired; **device signing still pending** — see `SEEKER_SUBMISSION.md` |

## Hard rule for submission language

Do **not** describe the web harness as a completed native Seeker app. The Seeker track requires an installable Android application with real MWA wallet connection, signing, and device-tested behavior.

## What is preserved

- **Assessment Unsigned** until issuer-authorized receipt  
- Evidence provenance labels (`[On-chain]` / `[Market]`)  
- No CoinGecko keys in the Android tree  
- Production/Demo flags untouched  
- Consumer Preview at `3700aee9` remains the default API host for the APK  

## Native app checklist

1. Gradle Compose app + MWA connect / `signMessagesDetached` — **code complete**  
2. Preview assess API (configurable `-PabraxasApiBaseUrl`, optional protection bypass) — **host-proven**  
3. `abraxas:seeker-token-trust:v1` digest acknowledgment — **unit-tested message format**  
4. Device / emulator evidence (screenshots / video) — **required for final GO** (not yet captured)  

