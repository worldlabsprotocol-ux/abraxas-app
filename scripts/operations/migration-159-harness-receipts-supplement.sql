-- DEPRECATED — incomplete: harness only; fails when partner_launchpad_verification_requests is missing.
-- Use instead: scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql
--
-- P0 supplemental DDL only — run on the Passport hybrid / trust-execution PostgreSQL target
-- after founder authorization, when health shows harness_receipt_table: false but other
-- migration 159 probes pass. Idempotent; does not drop or rewrite existing objects.
--
-- Verify before:
--   psql (transactional database URL env) -f scripts/build-854/trust-execution-schema-probes.sql
-- Verify after:
--   same probes; expect migration_159_harness_receipts probe to pass
--
-- Source of truth: supabase/migrations/159_trust_execution_transactional_state.sql (harness block)

begin;

create table if not exists public.partner_launchpad_harness_receipts (
  id uuid primary key default gen_random_uuid(),
  verification_request_id uuid references public.partner_launchpad_verification_requests(id) on delete set null,
  receipt_id text not null unique,
  application_id uuid not null references public.partner_launchpad_applications(id) on delete cascade,
  partner_id text not null,
  policy_id text not null,
  policy_version integer not null,
  public_payload jsonb not null,
  signature text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists partner_launchpad_harness_receipts_app_idx
  on public.partner_launchpad_harness_receipts (application_id, created_at desc);

alter table public.partner_launchpad_harness_receipts enable row level security;

grant select, insert, update, delete on public.partner_launchpad_harness_receipts to service_role;
grant select, insert, update, delete on public.partner_launchpad_harness_receipts to postgres;

commit;