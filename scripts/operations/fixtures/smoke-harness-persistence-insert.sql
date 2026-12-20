-- Rolled back by validate script; mirrors verificationExecution transaction shape.
begin;
with app as (
  select id, partner_id, policy_id, policy_version
  from public.partner_launchpad_applications
  where public_slug = 'fixture-sandbox-app'
  limit 1
),
ins_req as (
  insert into public.partner_launchpad_verification_requests
    (application_id, partner_id, policy_id, policy_version, scenario_id, idempotency_key, status)
  select id, partner_id, policy_id, policy_version, 'smoke', 'smoke-idem-1', 'completed'
  from app
  returning id
),
ins_harness as (
  insert into public.partner_launchpad_harness_receipts
    (verification_request_id, receipt_id, application_id, partner_id, policy_id, policy_version,
     public_payload, signature, expires_at)
  select
    ins_req.id,
    'receipt_smoke_1',
    app.id,
    app.partner_id,
    app.policy_id,
    app.policy_version,
    '{"smoke":"yes"}'::jsonb,
    'sig_smoke',
    now() + interval '1 hour'
  from app, ins_req
  returning application_id, partner_id
)
insert into public.partner_launchpad_usage_events (application_id, partner_id, event_kind, metadata)
select application_id, partner_id, 'verification_harness', '{"scenario_id":"smoke"}'::jsonb
from ins_harness;
rollback;