-- Disposable validation baseline: observed-schema subset (partners + applications only).
-- Does not create harness or verification_requests — those are applied by the operator supplement under test.

create extension if not exists pgcrypto;

create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null unique,
  company text not null,
  contact_name text,
  contact_email text,
  status text not null default 'active',
  allowed_environments text[] not null default array['sandbox', 'production'],
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.partner_launchpad_applications (
  id uuid primary key default gen_random_uuid(),
  public_slug text not null unique,
  partner_id text not null references public.partners(partner_id) on delete restrict,
  application_name text not null,
  display_name text not null,
  environment text not null default 'sandbox' check (environment in ('sandbox', 'production')),
  policy_id text not null,
  policy_version integer not null default 1,
  policy_template_id text not null,
  allowed_return_urls text[] not null default '{}'::text[],
  status text not null default 'active' check (status in ('active', 'suspended', 'pending')),
  idempotency_key text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.partners (partner_id, company)
values ('partner_fixture_sandbox', 'Fixture Co')
on conflict (partner_id) do nothing;

insert into public.partner_launchpad_applications (
  public_slug, partner_id, application_name, display_name,
  policy_id, policy_template_id
)
select
  'fixture-sandbox-app',
  'partner_fixture_sandbox',
  'Fixture Sandbox App',
  'Fixture Sandbox App',
  'wallet_control',
  'wallet_control'
where not exists (
  select 1 from public.partner_launchpad_applications where public_slug = 'fixture-sandbox-app'
);