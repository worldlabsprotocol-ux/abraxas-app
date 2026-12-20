-- Build #854 / migration 159: read-only Production schema probes (no secrets).
-- Run against the Passport hybrid direct PostgreSQL role. Do not apply migrations from this file.

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'wallet_scoped_trust_challenges'
) as migration_159_wallet_challenges;

select exists (
  select 1 from pg_proc
  where pronamespace = 'public'::regnamespace
    and proname = 'abraxas_consume_wallet_scoped_trust_challenge_atomic'
) as migration_159_consume_rpc;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'wallet_scoped_trust_execution_outcomes'
) as migration_159_execution_outcomes;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_verification_requests'
) as migration_159_launchpad_verification_requests;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_harness_receipts'
) as migration_159_harness_receipts;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_usage_events'
) as migration_159_launchpad_usage_events;

select (
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'partner_launchpad_signed_receipts'
      and column_name = 'receipt_id'
  )
  and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'partner_launchpad_signed_receipts'
      and column_name = 'public_payload'
  )
) as migration_159_trust_execution_receipt_link_shape;