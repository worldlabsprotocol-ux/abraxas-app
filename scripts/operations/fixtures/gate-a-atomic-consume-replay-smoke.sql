-- Read-only contract smoke: first consume ok, replay challenge_unavailable. Caller wraps in rollback.
-- Requires partner_launchpad_applications row and pgcrypto (extensions schema on Supabase).

insert into public.wallet_scoped_trust_challenges (
  id, partner_id, application_id, policy_id, policy_version, action, resource,
  wallet_address, origin, audience, uri, nonce, request_id, correlation_id,
  message_sha256, message, expires_at
)
select
  'gate_a_atomic_consume_smoke',
  a.partner_id,
  a.id,
  'gate_a_policy',
  1,
  'sandbox_smoke',
  'resource://gate-a',
  'GateAWalletSmoke1111111111111111111111',
  'https://abraxasworld.xyz',
  'abraxas:gate-a',
  'https://abraxasworld.xyz/gate-a',
  'gate_a_nonce_smoke_' || encode(gen_random_bytes(6), 'hex'),
  'gate_a_req_smoke',
  'gate_a_corr_smoke',
  repeat('c', 64),
  'gate-a atomic consume smoke',
  now() + interval '15 minutes'
from public.partner_launchpad_applications a
limit 1;

select (public.abraxas_consume_wallet_scoped_trust_challenge_atomic(
  'gate_a_atomic_consume_smoke',
  'GateAWalletSmoke1111111111111111111111',
  repeat('c', 64),
  (select partner_id from public.partner_launchpad_applications limit 1),
  (select id from public.partner_launchpad_applications limit 1),
  'sandbox_smoke'
)->>'ok')::boolean as first_consume_ok;

select public.abraxas_consume_wallet_scoped_trust_challenge_atomic(
  'gate_a_atomic_consume_smoke',
  'GateAWalletSmoke1111111111111111111111',
  repeat('c', 64),
  (select partner_id from public.partner_launchpad_applications limit 1),
  (select id from public.partner_launchpad_applications limit 1),
  'sandbox_smoke'
) as replay_consume_result;