-- Read-only verification for launchpad sandbox persistence (migration 159 launchpad slice).
-- Run against the Passport hybrid / trust-execution PostgreSQL target.

-- Table presence (all three required for recordSovereignVerificationRun)
select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_verification_requests'
) as partner_launchpad_verification_requests_table;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_harness_receipts'
) as partner_launchpad_harness_receipts_table;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_usage_events'
) as partner_launchpad_usage_events_table;

-- Prerequisites observed on operator-confirmed target
select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partners'
) as partners_table;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_applications'
) as partner_launchpad_applications_table;

-- Idempotency on verification requests
select exists (
  select 1 from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on tc.constraint_name = kcu.constraint_name
   and tc.table_schema = kcu.table_schema
 where tc.table_schema = 'public'
   and tc.table_name = 'partner_launchpad_verification_requests'
   and tc.constraint_type = 'UNIQUE'
   and kcu.column_name = 'idempotency_key'
) as verification_requests_idempotency_unique;

-- Harness → verification_requests FK (must reference launchpad table, not verification_requests)
select exists (
  select 1
  from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on tc.constraint_name = kcu.constraint_name
   and tc.table_schema = kcu.table_schema
  join information_schema.constraint_column_usage ccu
    on ccu.constraint_name = tc.constraint_name
   and ccu.table_schema = tc.table_schema
 where tc.table_schema = 'public'
   and tc.table_name = 'partner_launchpad_harness_receipts'
   and tc.constraint_type = 'FOREIGN KEY'
   and kcu.column_name = 'verification_request_id'
   and ccu.table_name = 'partner_launchpad_verification_requests'
) as harness_fk_to_launchpad_verification_requests;

-- Usage events → applications FK
select exists (
  select 1
  from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on tc.constraint_name = kcu.constraint_name
   and tc.table_schema = kcu.table_schema
  join information_schema.constraint_column_usage ccu
    on ccu.constraint_name = tc.constraint_name
   and ccu.table_schema = tc.table_schema
 where tc.table_schema = 'public'
   and tc.table_name = 'partner_launchpad_usage_events'
   and tc.constraint_type = 'FOREIGN KEY'
   and kcu.column_name = 'application_id'
   and ccu.table_name = 'partner_launchpad_applications'
) as usage_events_fk_to_launchpad_applications;

-- Harness receipt_id uniqueness
select exists (
  select 1 from information_schema.table_constraints tc
  join information_schema.key_column_usage kcu
    on tc.constraint_name = kcu.constraint_name
   and tc.table_schema = kcu.table_schema
 where tc.table_schema = 'public'
   and tc.table_name = 'partner_launchpad_harness_receipts'
   and tc.constraint_type = 'UNIQUE'
   and kcu.column_name = 'receipt_id'
) as harness_receipt_id_unique;

-- Column shape sanity (harness)
select exists (
  select 1 from information_schema.columns
  where table_schema = 'public'
    and table_name = 'partner_launchpad_harness_receipts'
    and column_name = 'public_payload'
) as harness_has_public_payload;

select exists (
  select 1 from information_schema.columns
  where table_schema = 'public'
    and table_name = 'partner_launchpad_harness_receipts'
    and column_name = 'signature'
) as harness_has_signature;

-- RLS enabled
select (
  select c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'partner_launchpad_verification_requests'
) as verification_requests_rls_enabled;

select (
  select c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'partner_launchpad_harness_receipts'
) as harness_receipts_rls_enabled;

select (
  select c.relrowsecurity
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'partner_launchpad_usage_events'
) as usage_events_rls_enabled;

-- Runtime grants (Supabase service_role; null when role absent)
select case
  when exists (select 1 from pg_roles where rolname = 'service_role') then
    has_table_privilege('service_role', 'public.partner_launchpad_verification_requests', 'INSERT')
  else null
end as verification_requests_service_role_insert;

select case
  when exists (select 1 from pg_roles where rolname = 'service_role') then
    has_table_privilege('service_role', 'public.partner_launchpad_harness_receipts', 'INSERT')
  else null
end as harness_receipts_service_role_insert;

select case
  when exists (select 1 from pg_roles where rolname = 'service_role') then
    has_table_privilege('service_role', 'public.partner_launchpad_usage_events', 'INSERT')
  else null
end as usage_events_service_role_insert;