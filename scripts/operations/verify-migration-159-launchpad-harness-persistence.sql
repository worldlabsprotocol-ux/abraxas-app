-- Read-only verification for launchpad harness persistence (migration 159 slices).
-- Run against the Passport hybrid / trust-execution PostgreSQL target.

-- Table presence
select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_verification_requests'
) as partner_launchpad_verification_requests_table;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_harness_receipts'
) as partner_launchpad_harness_receipts_table;

-- Prerequisites observed on operator-confirmed target
select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partners'
) as partners_table;

select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_applications'
) as partner_launchpad_applications_table;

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

-- Execution path also writes usage events (migration 159); flag if absent
select exists (
  select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'partner_launchpad_usage_events'
) as partner_launchpad_usage_events_table;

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