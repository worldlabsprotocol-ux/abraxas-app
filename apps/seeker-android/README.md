# Abraxas Seeker Android — status: scaffold only

**This is not a completed Seeker Mobile Apps submission.**

| Deliverable | Status |
|-------------|--------|
| Installable APK / AAB | Missing |
| Solana Mobile Wallet Adapter session | Missing |
| Device-tested connect + sign | Missing |
| Kotlin `MainActivity` placeholder | Present |
| Interim web harness (not native) | `/seeker/token-trust` on this branch |

## Intent

Reuse Abraxas `POST /api/token-trust-check/assess` (CoinGecko Pro + Solana RPC + canonical digests). The Android app must own MWA connection and message signing over:

```text
abraxas:seeker-token-trust:v1
wallet=<pubkey>
mint=<mint>
digest=<evidence digest>
receipt=unsigned
```

## Security

- Never embed `TOKEN_TRUST_CHECK_COINGECKO_API_KEY` in the APK  
- Wallet signature ≠ issuer Authority/Continuity receipt  
- Keep **Assessment Unsigned** labeling  

## Build blocker

Requires an authorized Preview base URL with Token Trust Check enabled. See `docs/hackathon/COINGECKO_PREVIEW_ACTIVATION.md`. Do not flip Production/Demo flags without founder authorization.
