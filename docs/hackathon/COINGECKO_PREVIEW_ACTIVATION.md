# Token Trust Check — Preview activation checklist (authorized only)

**Do not change Production or Demo Token Trust Check flags without separate founder authorization.**  
**Do not merge or enable Vercel auto-deploy without separate approval.**

This document lists what an authorized **Preview** environment needs so existing Token Trust Check + CoinGecko Pro can run. Code on `hackathon/coingecko-consumer-ttc` does **not** flip those flags.

## Gate: `isTokenTrustCheckEnabled()`

All of the following must be true (see `lib/tokenTrustCheck/config.ts`):

| Variable | Required value / notes |
|----------|-------------------------|
| `TOKEN_TRUST_CHECK_ENABLED` | `1` on the **Preview** deployment only |
| `TOKEN_TRUST_CHECK_COINGECKO_API_KEY` | CoinGecko key (never expose to browser / client bundles) |
| `TOKEN_TRUST_CHECK_COINGECKO_API_PLAN` | `pro` or `demo` (must match key type) |
| `TOKEN_TRUST_CHECK_DAILY_LIMIT` | Integer 1–1000 (Preview quota path historically used `50` with postgres) |
| `TOKEN_TRUST_CHECK_SOLANA_RPC_URL` | `https://…` Solana RPC (no embedded credentials in URL) |
| Quota provider | Upstash partner-flow store **or** Preview postgres quota path |

### Postgres Preview quota path (existing)

When `TOKEN_TRUST_CHECK_QUOTA_PROVIDER=postgres`, config also requires:

- `VERCEL_ENV=preview`
- `VERCEL_GIT_COMMIT_REF=codex/token-trust-check-preview` (current authorized Preview branch name in config)
- `TOKEN_TRUST_CHECK_DAILY_LIMIT=50`
- `TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL` matching the Demo Supabase project allow-list in `config.ts`

Hackathon consumer work may need config extension later to recognize `hackathon/coingecko-consumer-ttc` — **that is a separate authorization**, because it changes Preview gating.

## Vercel note

`vercel.json` currently has:

```json
"deploymentEnabled": {
  "feature/token-trust-check": false,
  "codex/token-trust-check-preview": false
}
```

Preview activation may require either a manual Vercel deploy of the authorized branch or flipping `deploymentEnabled` for that branch only — **founder approval required**.

## Smoke checks after Preview is live

1. `GET /token-trust-check` renders the journey (not the disabled stub).  
2. `POST /api/token-trust-check/assess` with USDC mint returns assessment + `receipt_issuance_status: "blocked"`.  
3. Evidence verify stage shows **Assessment Unsigned** / digest match.  
4. CoinGecko key never appears in network responses or client JS.  
5. Production and Demo deployments remain unchanged.
