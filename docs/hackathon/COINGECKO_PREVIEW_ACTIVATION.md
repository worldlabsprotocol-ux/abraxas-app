# Token Trust Check — Consumer Preview activation

**Branch:** `hackathon/coingecko-consumer-ttc`  
**Do not change Production or Demo Token Trust Check flags.**  
**Do not merge to `main` or enable automatic Git deployment without separate founder approval.**

## What this Preview reuses (do not rebuild)

- CoinGecko Pro Solana contract lookup (`lib/tokenTrustCheck/coingeckoIntegration.ts`)
- Solana RPC mint inspection + holder concentration
- Canonical evidence digests v1/v2 + client integrity check
- Preview-only PostgreSQL quota against the **Demo** Supabase project allow-list (`ocntwbxarpjeixdnzide`)
- TLS for quota: `rejectUnauthorized: true` (+ optional `TOKEN_TRUST_CHECK_QUOTA_CA_PEM`)

## Postgres Preview gate (code)

`TOKEN_TRUST_CHECK_QUOTA_PROVIDER=postgres` enables only when **all** hold:

| Condition | Required |
|-----------|----------|
| `VERCEL_ENV` | `preview` (Production/Demo cannot match) |
| `VERCEL_GIT_COMMIT_REF` | `codex/token-trust-check-preview` **or** `hackathon/coingecko-consumer-ttc` |
| `TOKEN_TRUST_CHECK_DAILY_LIMIT` | `50` |
| `TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL` | Demo project host + `token_trust_quota_login` (see `config.ts`) |

`hackathon/seeker-mobile` is **not** allow-listed for this postgres path.

## Full enablement checklist (`isTokenTrustCheckEnabled`)

Preview deployment must also have (values already used by the authorized Preview — confirm in Vercel UI; never paste secrets into git/chat):

| Variable | Notes |
|----------|--------|
| `TOKEN_TRUST_CHECK_ENABLED` | `1` on Preview only |
| `TOKEN_TRUST_CHECK_COINGECKO_API_KEY` | Server-only |
| `TOKEN_TRUST_CHECK_COINGECKO_API_PLAN` | `pro` (or `demo` if that is the configured key type) |
| `TOKEN_TRUST_CHECK_DAILY_LIMIT` | `50` for postgres path |
| `TOKEN_TRUST_CHECK_SOLANA_RPC_URL` | `https://…` with no URL-embedded credentials |
| `TOKEN_TRUST_CHECK_QUOTA_PROVIDER` | `postgres` |
| `TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL` | Existing Preview/Demo quota URL |
| `TOKEN_TRUST_CHECK_QUOTA_CA_PEM` | If previously required for TLS — keep as-is |

### Secrets scoping (inspected via `vercel env ls` — values never printed)

Project: `abraxas-app` (Preview). As of activation prep, **most** Token Trust Check variables are git-branch-scoped to `codex/token-trust-check-preview` only:

| Variable | Observed Preview scope |
|----------|------------------------|
| `TOKEN_TRUST_CHECK_ENABLED` | Preview (`codex/token-trust-check-preview`) |
| `TOKEN_TRUST_CHECK_QUOTA_PROVIDER` | Preview (`codex/token-trust-check-preview`) |
| `TOKEN_TRUST_CHECK_DAILY_LIMIT` | Preview (`codex/token-trust-check-preview`) |
| `TOKEN_TRUST_CHECK_COINGECKO_API_PLAN` | Preview (`codex/token-trust-check-preview`) |
| `TOKEN_TRUST_CHECK_SOLANA_RPC_URL` | Preview (`codex/token-trust-check-preview`) |
| `TOKEN_TRUST_CHECK_QUOTA_DATABASE_URL` | Preview (`codex/token-trust-check-preview`) |
| `TOKEN_TRUST_CHECK_QUOTA_CA_PEM` | Preview (`codex/token-trust-check-preview`) |
| `TOKEN_TRUST_CHECK_COINGECKO_API_KEY` | Both: all Preview **and** branch-scoped duplicate |

A manual Preview deploy of `hackathon/coingecko-consumer-ttc` **will not** receive the branch-scoped vars until the founder extends their git-branch scope (or recreates them for the Consumer branch). Prefer extending the existing Preview-scoped entries to also include `hackathon/coingecko-consumer-ttc` — do **not** create Production-scoped copies and do **not** paste secret values into chat/git.

Do **not** copy Production secrets into Preview.

## Deployment steps requiring founder approval

`vercel.json` keeps `deploymentEnabled["codex/token-trust-check-preview"]=false` and does **not** auto-enable the hackathon branch. Prefer a **manual** Preview deploy:

1. Confirm Preview env vars above exist and are **Preview**-scoped (not Production).  
2. Confirm Demo Supabase quota DB + `token_trust_quota` schema remain healthy.  
3. From a clean checkout of `hackathon/coingecko-consumer-ttc` (after this allow-list commit is pushed):

   ```bash
   # Manual Preview deploy — does not flip Production aliases
   vercel pull --yes --environment=preview
   vercel build --target=preview
   vercel deploy --prebuilt --target=preview
   ```

   Or use the Vercel dashboard: Deploy → select commit on `hackathon/coingecko-consumer-ttc` → Preview.

4. Do **not** set Production aliases to this deployment.  
5. Do **not** set `TOKEN_TRUST_CHECK_ENABLED=1` on Production or Demo.  
6. Optional later: set `git.deploymentEnabled["hackathon/coingecko-consumer-ttc"]=false` explicitly if you want Git pushes ignored (default may still build depending on project settings — verify dashboard).

## Smoke tests after Preview is live (must actually execute)

1. Open `https://<preview-host>/token-trust-check` — journey loads (not “unavailable”).  
2. Assess USDC mint `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`.  
3. Confirm UI bands: **On-chain** (mint + concentration), **Market** (CoinGecko price/volume/mcap/24h change), liquidity labeled as **proxy**.  
4. Verify stage: digest match + **Assessment Unsigned** / `receipt_issuance_status: "blocked"`.  
5. Confirm CoinGecko key never appears in client responses.  
6. Confirm Production and Demo URLs unchanged.

## Provenance labels (product contract)

| Label | Meaning |
|-------|---------|
| `[On-chain]` / On-chain facts | Solana RPC-verified mint / largest-account concentration |
| `[Market]` / Market evidence | CoinGecko third-party market observations |
| Assessment conclusions | Policy outcome; may remain uncertain |
| Liquidity proxy | Volume/market-cap ratio — **not** executable DEX depth |

## Stop conditions

- No merge to `main`  
- No Production/Demo activation  
- No automatic deployment enablement without separate approval  
- No live demo claim until the USDC assessment is actually run on Preview  
