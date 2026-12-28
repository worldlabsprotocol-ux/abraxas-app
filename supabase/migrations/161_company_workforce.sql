-- Company workforce authority. Bootstrap owners separately after verifying their Google identity.
-- No workforce grant participates in customer membership, legacy Admin, or signing.
begin;

create table public.abraxas_workforce_grants (
  identity_id text primary key check (identity_id ~ '^staff_[0-9a-f]{64}$'),
  role text not null check (role in ('owner','administrator','operations','security','auditor')),
  expires_at timestamptz,
  revoked_at timestamptz,
  check ((role = 'owner') = (expires_at is null)),
  check (role <> 'owner' or revoked_at is null)
);

create table public.abraxas_workforce_invitations (
  id uuid primary key default gen_random_uuid(),
  actor_id text not null references public.abraxas_workforce_grants(identity_id),
  target_id text not null check (target_id ~ '^staff_[0-9a-f]{64}$'),
  role text not null check (role in ('administrator','operations','security','auditor')),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  canceled_at timestamptz
);
create index abraxas_workforce_invitation_target_idx
  on public.abraxas_workforce_invitations(target_id, expires_at);

create table public.abraxas_workforce_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id text not null,
  target_id text not null,
  action text not null check (action in ('bootstrap','invite','accept','change_role','revoke','cancel')),
  previous_role text,
  role text,
  invitation_id uuid references public.abraxas_workforce_invitations(id),
  created_at timestamptz not null default now()
);
create index abraxas_workforce_audit_created_idx on public.abraxas_workforce_audit(created_at desc);

alter table public.abraxas_workforce_grants enable row level security;
alter table public.abraxas_workforce_invitations enable row level security;
alter table public.abraxas_workforce_audit enable row level security;
revoke all on public.abraxas_workforce_grants, public.abraxas_workforce_invitations, public.abraxas_workforce_audit
  from public, anon, authenticated, service_role;

create function public.abraxas_workforce(
  p_actor text,p_action text,p_target text,p_role text,p_invite uuid
) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
  actor_role text;
  issuer_role text;
  previous_role text;
  target_id_value text := p_target;
  role_value text := p_role;
  invitation_id_value uuid;
  invitation public.abraxas_workforce_invitations%rowtype;
begin
  if p_actor is null or p_actor !~ '^staff_[0-9a-f]{64}$' then
    return jsonb_build_object('ok',false,'code','denied');
  end if;
  if p_action not in ('overview','audit') then
    perform pg_advisory_xact_lock(hashtextextended('abraxas:workforce:mutations',0));
  end if;

  select role into actor_role from public.abraxas_workforce_grants
    where identity_id=p_actor and revoked_at is null and (expires_at is null or expires_at>clock_timestamp())
    for share;
  if p_action='overview' then
    return jsonb_build_object('ok',true,'role',actor_role,
      'invitations',coalesce((select jsonb_agg(to_jsonb(i) order by expires_at desc) from (
        select id,role,expires_at from public.abraxas_workforce_invitations
        where target_id=p_actor and accepted_at is null and canceled_at is null
      ) i),'[]'::jsonb),
      'members',case when actor_role in ('owner','administrator','operations','security') then
        coalesce((select jsonb_agg(to_jsonb(g) order by identity_id) from (
          select identity_id,role,expires_at,
            case when revoked_at is not null then 'revoked'
              when expires_at<=clock_timestamp() then 'expired' else 'active' end as status
          from public.abraxas_workforce_grants
        ) g),'[]'::jsonb) else '[]'::jsonb end,
      'pending',case when actor_role in ('owner','administrator') then
        coalesce((select jsonb_agg(to_jsonb(i) order by expires_at desc) from (
          select id,target_id,role,expires_at from public.abraxas_workforce_invitations
          where accepted_at is null and canceled_at is null
            and (actor_role='owner' or role in ('operations','auditor'))
        ) i),'[]'::jsonb) else '[]'::jsonb end);
  end if;

  if p_action='audit' then
    if actor_role is null or actor_role not in ('owner','security','auditor') then
      return jsonb_build_object('ok',false,'code','denied');
    end if;
    return jsonb_build_object('ok',true,'events',coalesce((select jsonb_agg(to_jsonb(event) order by created_at desc)
      from (select a.actor_id,a.target_id,a.action,a.previous_role,a.role,a.created_at from public.abraxas_workforce_audit a
        order by a.created_at desc,a.id desc limit 100) event),'[]'::jsonb));
  end if;

  if p_action='accept' then
    select * into invitation from public.abraxas_workforce_invitations
      where id=p_invite and target_id=p_actor and accepted_at is null and canceled_at is null
        and expires_at>clock_timestamp() for update;
    if not found then return jsonb_build_object('ok',false,'code','invitation_unavailable'); end if;
    select role into issuer_role from public.abraxas_workforce_grants
      where identity_id=invitation.actor_id and revoked_at is null and (expires_at is null or expires_at>clock_timestamp())
      for share;
    if issuer_role is distinct from 'owner' and
      (issuer_role is distinct from 'administrator' or invitation.role not in ('operations','auditor')) then
      return jsonb_build_object('ok',false,'code','invitation_unavailable');
    end if;
    select role into previous_role from public.abraxas_workforce_grants where identity_id=p_actor for update;
    insert into public.abraxas_workforce_grants as g(identity_id,role,expires_at)
      values(p_actor,invitation.role,clock_timestamp()+interval '90 days')
      on conflict(identity_id) do update set role=excluded.role,expires_at=excluded.expires_at,revoked_at=null
        where g.role<>'owner' and (g.revoked_at is not null or g.expires_at<=clock_timestamp());
    if not found then return jsonb_build_object('ok',false,'code','grant_conflict'); end if;
    update public.abraxas_workforce_invitations set accepted_at=clock_timestamp() where id=invitation.id;
    target_id_value:=p_actor;
    role_value:=invitation.role;
    invitation_id_value:=invitation.id;
  else
    if actor_role is null or actor_role not in ('owner','administrator') then
      return jsonb_build_object('ok',false,'code','denied');
    end if;
    if p_action='cancel' then
      update public.abraxas_workforce_invitations set canceled_at=clock_timestamp()
        where id=p_invite and accepted_at is null and canceled_at is null and expires_at>clock_timestamp()
          and (actor_role='owner' or role in ('operations','auditor'))
        returning id,target_id,role into invitation_id_value,target_id_value,role_value;
      if not found then return jsonb_build_object('ok',false,'code','invitation_unavailable'); end if;
    else
      if p_target is null or p_target=p_actor or p_target !~ '^staff_[0-9a-f]{64}$' then
        return jsonb_build_object('ok',false,'code','denied');
      end if;
      select role into previous_role from public.abraxas_workforce_grants where identity_id=p_target for update;
      if previous_role='owner' or (actor_role='administrator' and
        (previous_role in ('administrator','security') or p_role in ('administrator','security'))) then
        return jsonb_build_object('ok',false,'code','denied');
      end if;
      if p_action in ('invite','change_role') and
        (p_role is null or p_role not in ('administrator','operations','security','auditor')) then
        return jsonb_build_object('ok',false,'code','denied');
      end if;
      if p_action='invite' then
        if exists(select 1 from public.abraxas_workforce_grants where identity_id=p_target
          and revoked_at is null and (expires_at is null or expires_at>clock_timestamp())) then
          return jsonb_build_object('ok',false,'code','grant_conflict');
        end if;
        if exists(select 1 from public.abraxas_workforce_invitations where target_id=p_target
          and accepted_at is null and canceled_at is null and expires_at>clock_timestamp()) then
          return jsonb_build_object('ok',false,'code','invitation_pending');
        end if;
        insert into public.abraxas_workforce_invitations(actor_id,target_id,role,expires_at)
          values(p_actor,p_target,p_role,clock_timestamp()+interval '24 hours') returning id into invitation_id_value;
      elsif p_action in ('change_role','revoke') then
        if p_action='revoke' then role_value:=null; end if;
        update public.abraxas_workforce_grants
          set role=coalesce(role_value,role),
            revoked_at=case when p_action='revoke' then clock_timestamp() else null end
          where identity_id=p_target and role<>'owner' and revoked_at is null and expires_at>clock_timestamp();
        if not found then return jsonb_build_object('ok',false,'code','grant_unavailable'); end if;
        if p_action='revoke' then
          update public.abraxas_workforce_invitations set canceled_at=clock_timestamp()
            where (target_id=p_target or actor_id=p_target) and accepted_at is null and canceled_at is null;
        end if;
      else
        return jsonb_build_object('ok',false,'code','invalid_input');
      end if;
    end if;
  end if;

  insert into public.abraxas_workforce_audit(actor_id,target_id,action,previous_role,role,invitation_id)
    values(p_actor,target_id_value,p_action,previous_role,role_value,invitation_id_value);
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.abraxas_workforce(text,text,text,text,uuid) from public, anon, authenticated;
grant execute on function public.abraxas_workforce(text,text,text,text,uuid) to service_role;
commit;
