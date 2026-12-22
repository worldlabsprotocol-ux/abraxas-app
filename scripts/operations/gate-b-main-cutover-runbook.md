# Gate B — Production cutover to Supabase MAIN

**Prerequisite:** Gate A wallet schema on MAIN (`bztwutzprwsdrtqdpymf`). **Not authorized:** changing Vercel production database URL without separate founder approval.

## MAIN readiness probe (isolated — not legacy Vercel URL)

Use a **dedicated MAIN Postgres connection** (Supabase dashboard or team secret). **Do not** `source .env.production.local` and assume the production database URL is MAIN; Production still points at legacy.

```bash
export ABRAXAS_SOVEREIGN_ENV_CLASS=institutional
export MAIN_POSTGRES_URL="…from Supabase database settings…"
export ABRAXAS_DATABASE_URL="$MAIN_POSTGRES_URL"  # pragma: allowlist secret
npx tsx scripts/operations/probe-trust-execution-transactional-readonly.ts
```

Expect probe exit code zero (wallet-scoped and launchpad persistence gates both ready in JSON).

Schema probes:

```bash
psql "$MAIN_POSTGRES_URL" -f scripts/build-854/trust-execution-schema-probes.sql
```

Atomic consume regression (rolled back): wrap `scripts/operations/fixtures/gate-a-atomic-consume-replay-smoke.sql` in `begin; … rollback;`

## Legacy continuity (before cutover)

On **legacy** URL only (current Vercel production database URL after `vercel env pull`):

```sql
select count(*) filter (where consumed_at is null and expires_at > now()) as open_challenges
  from public.wallet_scoped_trust_challenges;
select count(*) as total_challenges from public.wallet_scoped_trust_challenges;
select count(*) as execution_outcomes from public.wallet_scoped_trust_execution_outcomes;
```

If legacy credentials are unavailable, **continuity risk is unknown** — do not assume empty; plan re-auth window or data migration.

## MAIN acceptance (before URL switch)

Point the app or institutional acceptance scripts at MAIN (via `MAIN_POSTGRES_URL` / transactional env as above):

1. Real Solana wallet signature (manual).
2. Scoped action execution.
3. Persisted harness and decision receipt (not synthetic fixture).
4. Export portable bundle; verify with `@abraxas/independent-verifier` off-host.
5. Replay challenge returns `challenge_unavailable`.

## Cutover (founder approval required)

1. Snapshot/decision on legacy state.
2. Vercel → Project → Production → set production database URL to MAIN connection string (same project ref).
3. Redeploy production; `bash scripts/operations/assert-production-apex-sha.sh`.
4. Apex `/api/sovereign/health` shows full trust-execution store ready.
5. Repeat Becker desktop/mobile first-time journey and Ansem off-host verify on **apex**.

## Rollback

- Revert Vercel production database URL to previous legacy value; redeploy.
- MAIN schema remains (idempotent); no automatic data sync from MAIN back to legacy.