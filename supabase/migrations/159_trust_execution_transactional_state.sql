-- Build #854 / P0 sandbox — durable wallet authorization + harness receipt state on operator PostgreSQL.
-- Apply to Production only after founder authorization and hybrid binding verification.

begin;

create table if not exists public.wallet_scoped_trust_challenges (
  id                   text        primary key,
  partner_id           text        not null references public.partners(partner_id),
  application_id       uuid        not null references public.partner_launchpad_applications(id) on delete cascade,
  policy_id            text        not null,
  policy_version       int         not null,
  action               text        not null,
  resource             text        not null,
  wallet_address       text        not null,
  origin               text        not null,
  audience             text        not null,
  uri                  text        not null,
  nonce                text        not null,
  request_id           text        not null,
  correlation_id       text        not null,
  message_sha256       text        not null,
  message              text        not null,
  session_context_hash text,
  subject_pseudonym_id text        not null default 'legacy_unbound',
  expires_at           timestamptz not null,
  consumed_at          timestamptz,
  authorization_ref    text,
  created_at           timestamptz not null default now(),
  constraint wallet_scoped_trust_challenges_nonce_uq unique (nonce)
);

create index if not exists wallet_scoped_trust_challenges_partner_expires_idx
  on public.wallet_scoped_trust_challenges (partner_id, expires_at);

create index if not exists wallet_scoped_trust_challenges_correlation_idx
  on public.wallet_scoped_trust_challenges (correlation_id);

create table if not exists public.wallet_scoped_trust_execution_outcomes (
  authorization_ref text primary key,
  challenge_id      text not null unique references public.wallet_scoped_trust_challenges(id),
  partner_id        text not null references public.partners(partner_id),
  application_id    uuid not null references public.partner_launchpad_applications(id) on delete cascade,
  receipt_id        text not null,
  correlation_id    text not null unique,
  decision_result   text not null check (decision_result in ('approved', 'denied', 'indeterminate')),
  finalized_at      timestamptz not null default now()
);

create or replace function public.abraxas_consume_wallet_scoped_trust_challenge_atomic(
  p_challenge_id text,
  p_wallet_address text,
  p_message_sha256 text,
  p_partner_id text,
  p_application_id uuid,
  p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_row public.wallet_scoped_trust_challenges%rowtype;
  v_auth_ref text;
begin
  v_auth_ref := 'waev_' || encode(pg_catalog.digest(p_challenge_id, 'sha256'), 'hex');
  v_auth_ref := substring(v_auth_ref from 1 for 29);

  update public.wallet_scoped_trust_challenges
     set consumed_at = pg_catalog.now(),
         authorization_ref = v_auth_ref
   where id = p_challenge_id
     and consumed_at is null
     and expires_at > pg_catalog.now()
     and wallet_address = p_wallet_address
     and message_sha256 = p_message_sha256
     and partner_id = p_partner_id
     and application_id = p_application_id
     and action = p_action
  returning * into v_row;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'challenge_unavailable');
  end if;

  return jsonb_build_object(
    'ok', (1 = 1),
    'authorization_ref', v_row.authorization_ref,
    'partner_id', v_row.partner_id,
    'application_id', v_row.application_id,
    'policy_id', v_row.policy_id,
    'policy_version', v_row.policy_version,
    'action', v_row.action,
    'message', v_row.message,
    'correlation_id', v_row.correlation_id
  );
end;
$$;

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

-- Wallet trust execution: receipt payload lives in public.decision_receipts (033+).
create table if not exists public.partner_launchpad_signed_receipts (
  receipt_id text primary key references public.decision_receipts(id),
  application_id uuid not null references public.partner_launchpad_applications(id) on delete cascade,
  partner_id text not null references public.partners(partner_id),
  revoked_at timestamptz
);

create index if not exists partner_launchpad_signed_receipts_app_idx
  on public.partner_launchpad_signed_receipts (application_id);

-- Launchpad harness: denormalized sandbox receipt material (separate from wallet trust execution).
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

create table if not exists public.partner_launchpad_usage_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.partner_launchpad_applications(id) on delete cascade,
  partner_id text not null,
  event_kind text not null,
  quantity integer not null default 1,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists partner_launchpad_usage_events_app_idx
  on public.partner_launchpad_usage_events (application_id, created_at desc);

alter table public.wallet_scoped_trust_challenges enable row level security;
alter table public.wallet_scoped_trust_execution_outcomes enable row level security;
alter table public.partner_launchpad_verification_requests enable row level security;
alter table public.partner_launchpad_signed_receipts enable row level security;
alter table public.partner_launchpad_harness_receipts enable row level security;
alter table public.partner_launchpad_usage_events enable row level security;

revoke all on function public.abraxas_consume_wallet_scoped_trust_challenge_atomic(text, text, text, text, uuid, text) from public;
revoke all on function public.abraxas_consume_wallet_scoped_trust_challenge_atomic(text, text, text, text, uuid, text) from anon;
revoke all on function public.abraxas_consume_wallet_scoped_trust_challenge_atomic(text, text, text, text, uuid, text) from authenticated;
grant execute on function public.abraxas_consume_wallet_scoped_trust_challenge_atomic(text, text, text, text, uuid, text) to service_role;

commit;