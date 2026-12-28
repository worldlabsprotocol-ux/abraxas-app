-- Recovery intake only. No evaluator, approval, or ownership mutation is exposed.
begin;
create table public.abraxas_owner_recovery_requests (
 id uuid primary key default gen_random_uuid(),
 scope text not null check(scope in ('company','customer')),
 tenant text not null,
 requester text not null,
 evidence_ref text not null check(evidence_ref ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 canceled_at timestamptz,
 check ((scope='company' and tenant='company' and requester ~ '^staff_[0-9a-f]{64}$') or
        (scope='customer' and requester ~ '^abx_ac_[0-9a-f]{32}$'))
);
create index abraxas_owner_recovery_requester_idx on public.abraxas_owner_recovery_requests(scope,tenant,requester,created_at desc);
alter table public.abraxas_owner_recovery_requests enable row level security;
revoke all on public.abraxas_owner_recovery_requests from public,anon,authenticated,service_role;

create function public.abraxas_owner_recovery_intake(p_scope text,p_tenant text,p_actor text,p_action text,p_ref text,p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if p_scope='company' and p_tenant='company' and p_actor ~ '^staff_[0-9a-f]{64}$' then
   perform 1 from public.abraxas_workforce_grants where identity_id=p_actor and role in ('administrator','security')
     and revoked_at is null and expires_at>clock_timestamp() for share;
 elsif p_scope='customer' and p_actor ~ '^abx_ac_[0-9a-f]{32}$' then
   perform 1 from public.abraxas_account_partner_memberships m join public.abraxas_accounts a using(account_id)
     where m.partner_id=p_tenant and m.account_id=p_actor and m.role='admin' and m.status='active'
       and a.status='active' for share of m,a;
 else
   return jsonb_build_object('ok',false,'code','denied');
 end if;
 if not found then return jsonb_build_object('ok',false,'code','denied'); end if;
 if p_action='list' then
   return jsonb_build_object('ok',true,'requests',coalesce((
     select jsonb_agg(to_jsonb(r) order by created_at desc) from (
       select id,evidence_ref,created_at,expires_at,canceled_at,
         case when canceled_at is not null then 'canceled' when expires_at<=clock_timestamp() then 'expired'
              else 'awaiting_independent_evidence' end as status
       from public.abraxas_owner_recovery_requests where scope=p_scope and tenant=p_tenant and requester=p_actor
       order by created_at desc,id desc limit 25
     ) r),'[]'::jsonb));
 end if;
 perform pg_advisory_xact_lock(hashtextextended('abraxas:owner-recovery:'||p_scope||':'||p_tenant||':'||p_actor,0));
 if p_action='submit' then
   if p_ref is null or p_ref !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$' then
     return jsonb_build_object('ok',false,'code','invalid_input');
   end if;
   if exists(select 1 from public.abraxas_owner_recovery_requests where scope=p_scope and tenant=p_tenant
     and requester=p_actor and canceled_at is null and expires_at>clock_timestamp()) then
     return jsonb_build_object('ok',false,'code','recovery_pending');
   end if;
   insert into public.abraxas_owner_recovery_requests(scope,tenant,requester,evidence_ref,expires_at)
     values(p_scope,p_tenant,p_actor,p_ref,clock_timestamp()+interval '7 days');
 elsif p_action='cancel' then
   update public.abraxas_owner_recovery_requests set canceled_at=clock_timestamp()
     where id=p_id and scope=p_scope and tenant=p_tenant and requester=p_actor
       and canceled_at is null and expires_at>clock_timestamp();
   if not found then return jsonb_build_object('ok',false,'code','recovery_unavailable'); end if;
 else
   return jsonb_build_object('ok',false,'code','denied');
 end if;
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.abraxas_owner_recovery_intake(text,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.abraxas_owner_recovery_intake(text,text,text,text,text,uuid) to service_role;
commit;
