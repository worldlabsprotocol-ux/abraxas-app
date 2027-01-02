begin;
create table public.abraxas_workforce_handovers (
 id uuid primary key default gen_random_uuid(),
 owner_id text not null references public.abraxas_workforce_grants(identity_id),
 successor_id text not null references public.abraxas_workforce_grants(identity_id),
 reviewer_id text references public.abraxas_workforce_grants(identity_id),
 created_at timestamptz not null default now(), expires_at timestamptz not null,
 approved_at timestamptz, completed_at timestamptz, canceled_at timestamptz,
 canceled_by text references public.abraxas_workforce_grants(identity_id), invalidated_at timestamptz,
 check (owner_id <> successor_id),
 check (reviewer_id is null or reviewer_id not in (owner_id,successor_id)),
 check (completed_at is null or approved_at is not null)
);
alter table public.abraxas_workforce_handovers enable row level security;
revoke all on public.abraxas_workforce_handovers from public,anon,authenticated,service_role;
create function public.abraxas_workforce_handover(p_actor text,p_action text,p_target text,p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 actor_role text;
 item public.abraxas_workforce_handovers%rowtype;
 eligible integer;
begin
 if p_action <> 'list' then
   perform pg_advisory_xact_lock(hashtextextended('abraxas:workforce:mutations',0));
 end if;
 select role into actor_role from public.abraxas_workforce_grants where identity_id=p_actor
   and revoked_at is null and (expires_at is null or expires_at>clock_timestamp()) for update;
 if actor_role is null or actor_role not in ('owner','administrator','security') then
   return jsonb_build_object('ok',false,'code','denied');
 end if;
 if p_action='list' then
   return jsonb_build_object('ok',true,'handover_role',actor_role,'handovers',coalesce((
     select jsonb_agg(to_jsonb(h) order by h.created_at desc) from (
       select * from public.abraxas_workforce_handovers
       where actor_role in ('owner','security') or p_actor in (owner_id,successor_id)
       order by created_at desc,id desc limit 50
     ) h),'[]'::jsonb));
 end if;
 if p_action='propose' then
   if actor_role<>'owner' or not exists (
     select 1 from public.abraxas_workforce_grants where identity_id=p_target and role='administrator'
       and revoked_at is null and expires_at>clock_timestamp()
   ) then return jsonb_build_object('ok',false,'code','denied'); end if;
   if exists(select 1 from public.abraxas_workforce_handovers where owner_id=p_actor
     and completed_at is null and canceled_at is null and invalidated_at is null and expires_at>clock_timestamp())
   then return jsonb_build_object('ok',false,'code','handover_pending'); end if;
   insert into public.abraxas_workforce_handovers(owner_id,successor_id,expires_at)
     values(p_actor,p_target,clock_timestamp()+interval '24 hours');
   return jsonb_build_object('ok',true);
 end if;
 select * into item from public.abraxas_workforce_handovers where id=p_id
   and completed_at is null and canceled_at is null and invalidated_at is null
   and expires_at>clock_timestamp() for update;
 if not found then return jsonb_build_object('ok',false,'code','handover_unavailable'); end if;
 if p_action='cancel' then
   if p_actor not in (item.owner_id,item.successor_id) then return jsonb_build_object('ok',false,'code','denied'); end if;
   update public.abraxas_workforce_handovers set canceled_at=clock_timestamp(),canceled_by=p_actor where id=item.id;
 elsif p_action='approve' then
   if p_actor in (item.owner_id,item.successor_id) or actor_role not in ('owner','security') or item.approved_at is not null then
     return jsonb_build_object('ok',false,'code','denied');
   end if;
   update public.abraxas_workforce_handovers set reviewer_id=p_actor,approved_at=clock_timestamp() where id=item.id;
 elsif p_action='complete' then
   if p_actor<>item.successor_id or actor_role<>'administrator' or item.approved_at is null then
     return jsonb_build_object('ok',false,'code','denied');
   end if;
   select count(*) into eligible from (
     select identity_id from public.abraxas_workforce_grants where revoked_at is null
       and (expires_at is null or expires_at>clock_timestamp()) and (
         (identity_id=item.owner_id and role='owner') or
         (identity_id=item.successor_id and role='administrator') or
         (identity_id=item.reviewer_id and role in ('security','owner'))
       ) for update
   ) verified;
   if eligible<>3 or item.expires_at<=clock_timestamp() then return jsonb_build_object('ok',false,'code','handover_unavailable'); end if;
   update public.abraxas_workforce_handovers set completed_at=clock_timestamp() where id=item.id;
   update public.abraxas_workforce_grants set role='owner',expires_at=null where identity_id=item.successor_id;
   update public.abraxas_workforce_grants set role='administrator',expires_at=clock_timestamp()+interval '90 days'
     where identity_id=item.owner_id;
   insert into public.abraxas_workforce_audit(actor_id,target_id,action,previous_role,role)
     values(p_actor,item.successor_id,'change_role','administrator','owner'),
           (p_actor,item.owner_id,'change_role','owner','administrator');
 else
   return jsonb_build_object('ok',false,'code','invalid_input');
 end if;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.abraxas_workforce_handover(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.abraxas_workforce_handover(text,text,text,uuid) to service_role;

create function public.abraxas_invalidate_workforce_handover()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if tg_op='UPDATE' and old.role is not distinct from new.role and
   old.revoked_at is not distinct from new.revoked_at and old.expires_at is not distinct from new.expires_at then return null; end if;
 update public.abraxas_workforce_handovers set invalidated_at=clock_timestamp()
   where old.identity_id in (owner_id,successor_id,reviewer_id)
     and completed_at is null and canceled_at is null and invalidated_at is null;
 return null;
end;
$$;
revoke all on function public.abraxas_invalidate_workforce_handover() from public,anon,authenticated,service_role;
create trigger abraxas_invalidate_workforce_handover after update of role,revoked_at,expires_at
 on public.abraxas_workforce_grants for each row execute function public.abraxas_invalidate_workforce_handover();
commit;
