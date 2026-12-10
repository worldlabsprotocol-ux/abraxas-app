# Seeker Mobile Apps — Abraxas Token Trust (native)

**Branch:** `hackathon/seeker-mobile`  
**Sibling Consumer (do not confuse):** `hackathon/coingecko-consumer-ttc` @ `3700aee9` (live Preview — preserve)

## What this submission is

A **native Android** app under `apps/seeker-android/` that:

1. Connects to an on-device MWA wallet (Seed Vault Wallet on Seeker, or another MWA wallet)
2. Calls Abraxas `POST /api/token-trust-check/assess` on an authorized **Preview** host
3. Displays CoinGecko **[Market]** observations and Solana **[On-chain]** evidence with **Assessment Unsigned**
4. Requests `signMessagesDetached` over `abraxas:seeker-token-trust:v1` digest acknowledgment

Wallet connection and wallet message signing are **not** issuer Authority/Continuity authorization.

## What this is not

- Not the interim web harness at `/seeker/token-trust`
- Not a Production/Demo activation
- Does **not** embed CoinGecko API keys in the APK

## Build & install

### Prerequisites

- JDK 17+
- Android SDK (API 35 / build-tools)
- Device or emulator with an MWA-compatible wallet installed

### Assemble debug APK

```powershell
cd apps/seeker-android
$env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot"  # adjust
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat :app:assembleDebug
```

Optional API base override (default is the working Consumer Preview host):

```powershell
.\gradlew.bat :app:assembleDebug -PabraxasApiBaseUrl=https://YOUR-PREVIEW-HOST
```

If the Preview host uses Vercel Deployment Protection (SSO), pass the **Protection Bypass for Automation** token at build time (never commit it):

```powershell
$env:VERCEL_PROTECTION_BYPASS = "<from Vercel → Project → Deployment Protection>"
.\gradlew.bat :app:assembleDebug
# or: -PabraxasProtectionBypass=<token>
```

The APK sends `x-vercel-protection-bypass` only when that value is non-empty. Default CI/committed builds leave it blank.

APK output:

```text
apps/seeker-android/app/build/outputs/apk/debug/app-debug.apk
```

Install:

```powershell
adb install -r apps/seeker-android/app/build/outputs/apk/debug/app-debug.apk
```

## Demo flow (device)

1. Open **Abraxas Seeker**
2. Tap **Connect MWA wallet** → approve in Seed Vault / Phantom / Solflare
3. Confirm USDC mint (default) → **Run Token Trust Check**
4. Review Market / On-chain findings and **Assessment Unsigned**
5. Tap **Sign digest acknowledgment** → approve message in wallet
6. Confirm local signature hex is shown; receipt remains unsigned

## Security boundaries

| Boundary | Status |
|----------|--------|
| CoinGecko key in APK | Forbidden / not present |
| Production Token Trust | Untouched |
| Demo Token Trust | Untouched |
| Consumer Preview | Reused as default API host only |
| Vercel bypass in repo | Not committed; optional local Gradle/env only |

## Validation evidence (2026-12-10)

| Check | Result |
|-------|--------|
| `assembleDebug` | **PASS** — `app-debug.apk` ~59 MB |
| `:app:testDebugUnitTest` | **PASS** — SigningMessage + HTTP error formatting |
| Host USDC assess via `vercel curl` (Preview `3700aee9`) | **PASS** — HTTP 200, CoinGecko `[Market]` + Solana `[On-chain]`, digest present, `receipt_issuance_status=blocked`, holder-concentration disclosed as incomplete |
| Unauthenticated public `Invoke-WebRequest` assess | **FAIL expected** — Vercel SSO 401 Protected deployment |
| `adb devices` | **Empty** — no physical device attached |
| Android emulator package | **Not installed** on this workstation |
| MWA connect / `signMessagesDetached` on device | **Not executed** — compile + API surface verified via javap (`Success.payload`, `SignMessagesResult.messages[].signatures`); runtime acceptance gate remains |

### Host assess snapshot (redacted)

- Mint: `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` (USDC)
- Decision / label: Sufficient Evidence
- Sample findings: `[Market] Token identity on CoinGecko: USDC`; `[On-chain] Holder concentration could not be computed…`
- Evidence digest: `8068dd668861ee9b800bb3e683b7c2d2b9d363d46e09455d7b64880c11f65c8c` (run-specific)

## Remaining acceptance gates

1. Attach Seeker (or emulator + MWA wallet) and complete connect → assess → sign → failure paths.
2. For assess from the APK against SSO-protected Preview: rebuild with `VERCEL_PROTECTION_BYPASS` / `-PabraxasProtectionBypass`, **or** temporarily make that Preview publicly reachable for judges (operator decision — do not weaken Production).
3. Capture screenshots / short demo recording of the native journey.

## Recording checklist

- Connect wallet sheet
- Assessment result with Market + On-chain labels
- Assessment Unsigned banner
- Wallet signing prompt + resulting signature panel

## GO / NO-GO

**CONDITIONAL GO for code + APK artifact.**  
**NO-GO for final Seeker track submission** until device/emulator MWA connect+sign is demonstrated and Preview assess is reachable from the installed APK (bypass build or public Preview).
