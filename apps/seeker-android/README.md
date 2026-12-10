# Abraxas Seeker Android

Native Android client for the Superteam **Seeker Mobile Apps** track.

## Status

| Deliverable | Status |
|-------------|--------|
| Gradle / Compose app | Implemented |
| Solana Mobile Wallet Adapter connect + `signMessages` | Implemented |
| Assess API client (Preview base URL, no CoinGecko secrets) | Implemented |
| Market / On-chain / Assessment Unsigned UI | Implemented |
| Installable debug APK | **Built** — `app/build/outputs/apk/debug/app-debug.apk` |
| Unit tests | SigningMessage + HTTP error formatting |
| Host Preview USDC assess (`vercel curl`) | Pass on Consumer Preview `3700aee9` |
| Physical Seeker / emulator MWA acceptance | **Pending** — no device/AVD on build host; see submission doc |
| Public Preview assess without SSO/bypass | Blocked by Vercel Deployment Protection (401) |

## Quick build

```powershell
cd apps/seeker-android
.\gradlew.bat :app:assembleDebug
```

Default API host is the authorized Consumer Preview deployment. Override with:

```powershell
.\gradlew.bat :app:assembleDebug "-PabraxasApiBaseUrl=https://YOUR-PREVIEW"
```

## Message domain

```text
abraxas:seeker-token-trust:v1
wallet=<pubkey>
mint=<mint>
digest=<evidence digest>
receipt=unsigned
```

## Related

- Submission notes: `docs/hackathon/SEEKER_SUBMISSION.md`
- Interim web harness (not the native submission): `/seeker/token-trust`
