-- P0 — Launchpad harness persistence (dependency-ordered supplement)
--
-- Confirmed operator gap: partners + partner_launchpad_applications exist;
-- partner_launchpad_verification_requests and partner_launchpad_harness_receipts are missing.
--
-- Source of truth: supabase/migrations/159_trust_execution_transactional_state.sql (lines 100–143, 160–162)
-- Do NOT substitute public.verification_requests or drop harness → verification_requests FK.
--
-- Operator: founder authorization only. Verify before/after with:
--   scripts/operations/verify-migration-159-launchpad-harness-persistence.sql
--
-- Idempotent (CREATE IF NOT EXISTS). Does not alter or drop existing objects.

begin;

-- 1) Prerequisite: verification requests (harness FK target)
create table if not exists public.partner_launchpad_verification_requests (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.partner_launchpad_applications(id) on delete cascade,
  partner_id text not null references public.partners(partner_id) on delete cascade,
  policy_id text not null,
  policy_version integer not null,
  scenario_id text,
  idempotency_key text unique,
  status text not null default 'completed' check (status in ('pending', 'completed', 'failed')),
  created_at timestamptz not null default now()
);

create index if not exists partner_launchpad_verification_requests_app_idx
  on public.partner_launchpad_verification_requests (application_id, created_at desc);

-- 2) Harness receipts (denormalized sandbox material; FK preserved)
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

-- 3) RLS + tenant boundary (match migration 159; service_role bypasses RLS on Supabase)
alter table public.partner_launchpad_verification_requests enable row level security;
alter table public.partner_launchpad_harness_receipts enable row level security;

do $abx$
begin
  revoke all on public.partner_launchpad_verification_requests from public;
  revoke all on public.partner_launchpad_harness_receipts from public;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.partner_launchpad_verification_requests from anon;
    revoke all on public.partner_launchpad_harness_receipts from anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.partner_launchpad_verification_requests from authenticated;
    revoke all on public.partner_launchpad_harness_receipts from authenticated;
  end if;
end
$abx$;

do $abx$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select, insert, update, delete on public.partner_launchpad_verification_requests to service_role;
    grant select, insert, update, delete on public.partner_launchpad_harness_receipts to service_role;
  end if;
  if exists (select 1 from pg_roles where rolname = 'postgres') then
    grant select, insert, update, delete on public.partner_launchpad_verification_requests to postgres;
    grant select, insert, update, delete on public.partner_launchpad_harness_receipts to postgres;
  end if;
end
$abx$;

commit;