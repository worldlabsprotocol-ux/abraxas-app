-- Sovereign Launchpad harness receipts (denormalized). Trust execution uses partner_launchpad_signed_receipts link shape in sovereign slice.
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

revoke all on public.partner_launchpad_harness_receipts from public;
grant select, insert, update on public.partner_launchpad_harness_receipts to abraxas_runtime;

commit;