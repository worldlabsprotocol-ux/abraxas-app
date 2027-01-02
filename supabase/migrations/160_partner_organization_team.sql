-- Customer organization delegation on the native account database.
begin;

create table public.abraxas_partner_team_invites (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null,
  issuer_account_id text not null,
  target_account_id text not null,
  role text not null check (role in ('admin', 'operator')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  canceled_at timestamptz,
  check (issuer_account_id <> target_account_id)
);
create index abraxas_partner_team_invites_target_idx
  on public.abraxas_partner_team_invites (target_account_id, expires_at);
create index abraxas_partner_team_invites_partner_idx
  on public.abraxas_partner_team_invites (partner_id, expires_at);
create table public.abraxas_partner_team_events (
  id uuid primary key default gen_random_uuid(),
  partner_id text not null,
  actor_account_id text not null,
  action text not null check (action in ('invite','accept','decline','change_role','revoke','cancel')),
  target_account_id text not null,
  role text check (role in ('admin','operator')),
  invitation_id uuid references public.abraxas_partner_team_invites(id),
  created_at timestamptz not null default now()
);
alter table public.abraxas_partner_team_invites enable row level security;
alter table public.abraxas_partner_team_events enable row level security;
revoke all on public.abraxas_partner_team_invites, public.abraxas_partner_team_events
  from public, anon, authenticated, service_role;

create function public.abraxas_partner_team(
  p_actor text, p_action text, p_partner text, p_target text, p_role text, p_invite uuid
) returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  actor_role text;
  invitation public.abraxas_partner_team_invites%rowtype;
  target_account text := p_target;
  target_role text := p_role;
  invitation_id uuid;
  affected integer;
begin
  if not exists (select 1 from public.abraxas_accounts where account_id=p_actor and status='active') then
    return jsonb_build_object('ok',false,'code','denied');
  end if;
  if p_action='inbox' then
    return jsonb_build_object('ok',true,'invitations',coalesce((
      select jsonb_agg(jsonb_build_object('id',id,'partner_id',partner_id,'role',role,'expires_at',expires_at)
          order by expires_at desc)
      from public.abraxas_partner_team_invites
      where target_account_id=p_actor and consumed_at is null and canceled_at is null
    ),'[]'::jsonb));
  end if;
  if p_partner is null then
    return jsonb_build_object('ok',false,'code','invalid_input');
  end if;
  if p_action <> 'list' then
    perform pg_advisory_xact_lock(hashtextextended('abraxas_partner_team:' || p_partner,0));
  end if;
  if p_action in ('accept','decline') then
    select * into invitation from public.abraxas_partner_team_invites
      where id=p_invite and partner_id=p_partner
        and target_account_id=p_actor for update;
    if not found or invitation.consumed_at is not null or invitation.canceled_at is not null
       or invitation.expires_at <= clock_timestamp() then
      return jsonb_build_object('ok',false,'code','invitation_unavailable');
    end if;
    target_account := invitation.target_account_id;
    target_role := invitation.role;
    invitation_id := invitation.id;
  end if;
  if p_action='accept' then
    perform 1 from public.abraxas_account_partner_memberships
      where partner_id=p_partner and account_id=invitation.issuer_account_id
        and role='owner' and status='active' and exists (select 1 from public.abraxas_accounts a where a.account_id=invitation.issuer_account_id and a.status='active') for update;
    if not found then
      return jsonb_build_object('ok',false,'code','invitation_unavailable');
    end if;
    insert into public.abraxas_account_partner_memberships as membership (account_id,partner_id,role,status)
      values (p_actor,p_partner,target_role,'active')
      on conflict (account_id,partner_id) do update set role=excluded.role,status='active'
        where membership.status='revoked' and membership.role <> 'owner';
    if not found then return jsonb_build_object('ok',false,'code','membership_conflict'); end if;
    update public.abraxas_partner_team_invites set consumed_at=clock_timestamp() where id=invitation_id;
    insert into public.abraxas_account_partner_membership_grants(account_id,partner_id,grant_method,metadata)
      values(p_actor,p_partner,'invitation',jsonb_build_object('invitation_id',invitation_id,'role',target_role));
  elsif p_action='decline' then
    update public.abraxas_partner_team_invites set canceled_at=clock_timestamp() where id=invitation_id;
  else
    select role into actor_role from public.abraxas_account_partner_memberships
      where partner_id=p_partner and account_id=p_actor and status='active' for update;
    if actor_role is null or actor_role not in ('owner','admin') then
      return jsonb_build_object('ok',false,'code','denied');
    end if;
    if p_action='list' then
      return jsonb_build_object('ok',true,'role',actor_role,'members',coalesce((
        select jsonb_agg(jsonb_build_object('account_id',account_id,'role',role,'status',status)
          order by account_id)
        from public.abraxas_account_partner_memberships where partner_id=p_partner
      ),'[]'::jsonb),'invitations',coalesce((
        select jsonb_agg(jsonb_build_object('id',id,'target_account_id',target_account_id,
          'role',role,'expires_at',expires_at) order by expires_at desc)
        from public.abraxas_partner_team_invites
        where partner_id=p_partner and consumed_at is null and canceled_at is null
      ),'[]'::jsonb));
    end if;
    -- Owners delegate non-owner roles. Ownership and succession are outside this workflow.
    if actor_role <> 'owner' or target_account = p_actor then
      return jsonb_build_object('ok',false,'code','denied');
    end if;
    if p_action='invite' then
      if target_role is null or target_role not in ('admin','operator') or not exists (
        select 1 from public.abraxas_accounts where account_id=target_account and status='active'
      ) then return jsonb_build_object('ok',false,'code','member_unavailable'); end if;
      if exists (select 1 from public.abraxas_account_partner_memberships
        where partner_id=p_partner and account_id=target_account and (status='active' or role='owner')) then
        return jsonb_build_object('ok',false,'code','membership_conflict');
      end if;
      if exists (select 1 from public.abraxas_partner_team_invites
        where partner_id=p_partner and target_account_id=target_account and consumed_at is null
          and canceled_at is null and expires_at>clock_timestamp()) then
        return jsonb_build_object('ok',false,'code','invitation_pending');
      end if;
      insert into public.abraxas_partner_team_invites(partner_id,issuer_account_id,target_account_id,role,expires_at)
        values(p_partner,p_actor,target_account,target_role,clock_timestamp()+interval '24 hours')
        returning id into invitation_id;
    elsif p_action='change_role' then
      if target_role is null or target_role not in ('admin','operator') then
        return jsonb_build_object('ok',false,'code','invalid_input');
      end if;
      update public.abraxas_account_partner_memberships set role=target_role
        where partner_id=p_partner and account_id=target_account and status='active' and role <> 'owner';
      if not found then return jsonb_build_object('ok',false,'code','member_unavailable'); end if;
    elsif p_action='revoke' then
      target_role := null;
      update public.abraxas_account_partner_memberships set status='revoked'
        where partner_id=p_partner and account_id=target_account and status='active' and role <> 'owner';
      get diagnostics affected = row_count;
      if affected=0 then return jsonb_build_object('ok',false,'code','member_unavailable'); end if;
      update public.abraxas_partner_team_invites set canceled_at=clock_timestamp()
        where partner_id=p_partner and target_account_id=target_account
          and consumed_at is null and canceled_at is null;
    elsif p_action='cancel' then
      update public.abraxas_partner_team_invites set canceled_at=clock_timestamp()
        where id=p_invite and partner_id=p_partner and consumed_at is null and canceled_at is null
          and expires_at>clock_timestamp()
        returning id,target_account_id,role into invitation_id,target_account,target_role;
      if not found then return jsonb_build_object('ok',false,'code','invitation_unavailable'); end if;
    else
      return jsonb_build_object('ok',false,'code','invalid_input');
    end if;
  end if;
  insert into public.abraxas_partner_team_events(partner_id,actor_account_id,action,target_account_id,role,invitation_id)
    values(p_partner,p_actor,p_action,target_account,target_role,invitation_id);
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.abraxas_partner_team(text,text,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.abraxas_partner_team(text,text,text,text,text,uuid) to service_role;
commit;
