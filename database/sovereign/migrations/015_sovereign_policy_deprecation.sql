-- Match the policy lifecycle field read by sovereign receipt validity.
-- Existing policies retain their current status and no scheduled deprecation.
alter table public.partner_policies
  add column if not exists deprecate_effective_at timestamptz;
