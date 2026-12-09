# Abraxas Seeker Android (Superteam Seeker Mobile track)

Native Android shell for the **Seeker** submission. Assessment logic stays on Abraxas (`POST /api/token-trust-check/assess`). This app owns wallet connection + message signing via **Solana Mobile Wallet Adapter (MWA)**.

## Distinct from Consumer track

| | Consumer | Seeker |
|--|----------|--------|
| Entry | `/token-trust-check` | This app → `/seeker/token-trust` or MWA sign flow |
| Wallet | Optional | Required |
| Signature | None | Wallet signs `abraxas:seeker-token-trust:v1` digest message |
| Claim | Unsigned evidence + digest verify | Same assessment + **wallet acknowledgment** (still not an issuer receipt) |

## Build plan (authorized Preview URL required)

1. Point `ABRAXAS_PREVIEW_BASE_URL` at the authorized Token Trust Preview host.  
2. Use Solana Mobile Stack / MWA to connect a Seed Vault or compatible wallet.  
3. Call assess API with a mint; display provenance-labeled result.  
4. `signMessages` over the canonical acknowledgment string (see `SeekerTokenTrustClient.tsx`).  
5. Show signature + digest; never display CoinGecko API keys.

## Scaffold status

- Kotlin package path: `app/src/main/java/com/abraxas/seeker/`
- Web fallback journey already in Abraxas: `/seeker/token-trust`
- Full Gradle/MWA wiring is next implementation step once Preview base URL is authorized

## Security

- No CoinGecko credentials in the APK  
- Do not claim cryptographic issuer receipts from wallet signatures alone  
- Do not enable post-quantum experimental paths for this hackathon track  
