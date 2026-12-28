-- Transactional handover between existing, independently authenticated tenant members.
begin;
create table public.abraxas_organization_handovers (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null,
  owner_id text not null references public.abraxas_accounts(account_id),
  successor_id text not null references public.abraxas_accounts(account_id),
  reviewer_id text references public.abraxas_accounts(account_id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  approved_at timestamptz,
  completed_at timestamptz,
  canceled_at timestamptz,
  canceled_by text references public.abraxas_accounts(account_id),
  invalidated_at timestamptz,
  check (owner_id <> successor_id),
  check (reviewer_id is null or reviewer_id not in (owner_id, successor_id)),
  check (completed_at is null or approved_at is not null)
);
create index abraxas_organization_handovers_tenant_idx
  on public.abraxas_organization_handovers(partner_id,expires_at);
alter table public.abraxas_organization_handovers enable row level security;
revoke all on public.abraxas_organization_handovers from public, anon, authenticated, service_role;

create function public.abraxas_organization_handover(
  p_actor text,p_action text,p_partner text,p_target text,p_id uuid
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor_role text;
  request public.abraxas_organization_handovers%rowtype;
  eligible integer;
begin
  -- Serialize with team invitation, role and revocation operations in migration 160.
  if p_action <> 'list' then
    perform pg_advisory_xact_lock(hashtextextended('abraxas_partner_team:' || p_partner,0));
  end if;
  select m.role into actor_role
  from public.abraxas_account_partner_memberships m join public.abraxas_accounts a using (account_id)
  where m.account_id=p_actor and m.partner_id=p_partner and m.status='active' and a.status='active'
  for update of m,a;
  if actor_role is null or actor_role not in ('owner','admin') then
    return jsonb_build_object('ok',false,'code','denied');
  end if;
  if p_action='list' then
    return jsonb_build_object('ok',true,'handover_role',actor_role,'handovers',coalesce((
      select jsonb_agg(to_jsonb(h) order by h.created_at desc) from (
        select id,owner_id,successor_id,reviewer_id,expires_at,approved_at,completed_at,canceled_at,canceled_by,invalidated_at,created_at
        from public.abraxas_organization_handovers where partner_id=p_partner
        order by created_at desc,id desc limit 50
      ) h),'[]'::jsonb));
  end if;
  if p_action='propose' then
    if actor_role <> 'owner' or p_target is null or p_target=p_actor or not exists (
      select 1 from public.abraxas_account_partner_memberships m join public.abraxas_accounts a using(account_id)
      where m.account_id=p_target and m.partner_id=p_partner and m.role='admin' and m.status='active' and a.status='active'
    ) then return jsonb_build_object('ok',false,'code','denied'); end if;
    if exists (
      select 1 from public.abraxas_organization_handovers where partner_id=p_partner and owner_id=p_actor
        and expires_at>clock_timestamp() and completed_at is null and canceled_at is null and invalidated_at is null
    ) then return jsonb_build_object('ok',false,'code','handover_pending'); end if;
    insert into public.abraxas_organization_handovers(partner_id,owner_id,successor_id,expires_at)
      values(p_partner,p_actor,p_target,clock_timestamp()+interval '24 hours');
    return jsonb_build_object('ok',true);
  end if;

  select * into request from public.abraxas_organization_handovers
    where id=p_id and partner_id=p_partner and completed_at is null and canceled_at is null and invalidated_at is null
      and expires_at>clock_timestamp() for update;
  if not found then return jsonb_build_object('ok',false,'code','handover_unavailable'); end if;

  if p_action='cancel' then
    if p_actor<>request.owner_id and p_actor<>request.successor_id then
      return jsonb_build_object('ok',false,'code','denied');
    end if;
    update public.abraxas_organization_handovers set canceled_at=clock_timestamp(),canceled_by=p_actor where id=request.id;
  elsif p_action='approve' then
    if p_actor in (request.owner_id,request.successor_id) or request.approved_at is not null then
      return jsonb_build_object('ok',false,'code','denied');
    end if;
    update public.abraxas_organization_handovers
      set reviewer_id=p_actor,approved_at=clock_timestamp() where id=request.id;
  elsif p_action='complete' then
    if p_actor<>request.successor_id or actor_role<>'admin' or request.approved_at is null then
      return jsonb_build_object('ok',false,'code','denied');
    end if;
    -- Lock and recheck each participant against current accounts and membership.
    select count(*) into eligible from (
      select m.account_id from public.abraxas_account_partner_memberships m join public.abraxas_accounts a using(account_id)
      where m.partner_id=p_partner and m.status='active' and a.status='active' and (
        (m.account_id=request.owner_id and m.role='owner') or
        (m.account_id=request.successor_id and m.role='admin') or
        (m.account_id=request.reviewer_id and m.role in ('owner','admin'))
      ) for update of m,a
    ) current_participants;
    if eligible<>3 or request.expires_at<=clock_timestamp() then
      return jsonb_build_object('ok',false,'code','handover_unavailable');
    end if;
    update public.abraxas_organization_handovers set completed_at=clock_timestamp() where id=request.id;
    update public.abraxas_account_partner_memberships set role='owner'
      where account_id=request.successor_id and partner_id=p_partner;
    update public.abraxas_account_partner_memberships set role='admin'
      where account_id=request.owner_id and partner_id=p_partner;
  else
    return jsonb_build_object('ok',false,'code','invalid_input');
  end if;
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.abraxas_organization_handover(text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.abraxas_organization_handover(text,text,text,text,uuid) to service_role;
-- Prior approvals cannot become valid again after revocation and reinstatement.
create function public.abraxas_invalidate_organization_handover()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if tg_op='UPDATE' and old.role is not distinct from new.role and old.status is not distinct from new.status then
    return null;
  end if;
  update public.abraxas_organization_handovers
    set invalidated_at=clock_timestamp()
    where partner_id=old.partner_id and old.account_id in (owner_id,successor_id,reviewer_id)
      and completed_at is null and canceled_at is null and invalidated_at is null;
  return null;
end;
$$;
revoke all on function public.abraxas_invalidate_organization_handover() from public,anon,authenticated,service_role;
create trigger abraxas_invalidate_organization_handover
  after update of role,status or delete on public.abraxas_account_partner_memberships
  for each row execute function public.abraxas_invalidate_organization_handover();
commit;
