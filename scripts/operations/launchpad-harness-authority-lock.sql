-- Institutional PostgreSQL only. Apply after the mirror and migration 159 supplement.
-- Review and grant EXECUTE separately to the exact institutional runtime role.
-- The definer owns the mirror or has the narrowly required row-lock privilege.
begin;
create function public.abraxas_lock_launchpad_harness_authority(
  p_application_id uuid, p_partner_id text, p_policy_id text,
  p_policy_version integer, p_source_revision timestamptz
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  -- FOR SHARE conflicts with a concurrent non-key authority update, including suspension.
  perform 1 from public.partner_launchpad_applications
    where id = p_application_id and partner_id = p_partner_id and policy_id = p_policy_id
      and policy_version = p_policy_version and environment = 'sandbox' and status = 'active'
      and authority_source_revision = p_source_revision
    for share;
  return found;
end;
$$;
revoke all on function public.abraxas_lock_launchpad_harness_authority(uuid,text,text,integer,timestamptz)
  from public, anon, authenticated, service_role;
commit;
