-- Recovery review mechanics. Sources, verifications, and appointments are
-- provisioned by separate authorized custody procedures. None are seeded here.
begin;
create table public.abraxas_recovery_reviewers (
 id uuid primary key default gen_random_uuid(),
 scope text not null check(scope in ('customer','company')),
 tenant text not null,
 actor text not null,
 appointment_ref text not null check(length(appointment_ref) between 3 and 128),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 check ((scope='company' and tenant='company' and actor ~ '^staff_[0-9a-f]{64}$')
     or (scope='customer' and actor ~ '^abx_ac_[0-9a-f]{32}$'))
);
create index abraxas_recovery_reviewers_scope_idx on public.abraxas_recovery_reviewers(scope,tenant,actor);
create table public.abraxas_recovery_evidence_sources (
 id uuid primary key default gen_random_uuid(),
 scope text not null check(scope in ('customer','company')),
 tenant text not null,
 authority_ref text not null check(length(authority_ref) between 3 and 128),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 check(scope <> 'company' or tenant='company')
);
create table public.abraxas_recovery_verifications (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.abraxas_owner_recovery_requests(id),
 source_id uuid not null references public.abraxas_recovery_evidence_sources(id),
 evidence_ref text not null,
 verifier_ref text not null check(length(verifier_ref) between 3 and 128),
 finding text not null check(finding in ('verified','rejected')),
 verified_at timestamptz not null default now(),
 expires_at timestamptz not null,
 revoked_at timestamptz,
 check(expires_at>verified_at)
);
create index abraxas_recovery_verifications_request_idx on public.abraxas_recovery_verifications(request_id,verified_at desc);
create table public.abraxas_recovery_decisions (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references public.abraxas_owner_recovery_requests(id),
 appointment_id uuid not null references public.abraxas_recovery_reviewers(id),
 actor text not null,
 evidence_id uuid references public.abraxas_recovery_verifications(id),
 decision text not null check(decision in ('approve','reject')),
 decided_at timestamptz not null default now(),
 check(decision<>'approve' or evidence_id is not null),
 unique(request_id,appointment_id)
);
alter table public.abraxas_recovery_reviewers enable row level security;
alter table public.abraxas_recovery_evidence_sources enable row level security;
alter table public.abraxas_recovery_verifications enable row level security;
alter table public.abraxas_recovery_decisions enable row level security;
revoke all on public.abraxas_recovery_reviewers,public.abraxas_recovery_evidence_sources,
 public.abraxas_recovery_verifications,public.abraxas_recovery_decisions from public,anon,authenticated,service_role;

create function public.abraxas_recovery_reviewer_eligible(p_scope text,p_tenant text,p_actor text)
returns boolean language sql stable set search_path=pg_catalog as $$
 select case when p_scope='company' and p_tenant='company' then exists(
   select 1 from public.abraxas_workforce_grants where identity_id=p_actor and role='security'
     and revoked_at is null and expires_at>statement_timestamp()
 ) when p_scope='customer' then exists(
   select 1 from public.abraxas_accounts where account_id=p_actor and status='active'
 ) and not exists(
   select 1 from public.abraxas_account_partner_memberships
   where partner_id=p_tenant and account_id=p_actor and status='active'
 ) else false end;
$$;
revoke all on function public.abraxas_recovery_reviewer_eligible(text,text,text) from public,anon,authenticated,service_role;

create function public.abraxas_recovery_evidence(p_request uuid)
returns uuid language sql stable set search_path=pg_catalog as $$
 select v.id from public.abraxas_owner_recovery_requests r
 join lateral (select * from public.abraxas_recovery_verifications where request_id=r.id
   order by verified_at desc,id desc limit 1) v on true
 join public.abraxas_recovery_evidence_sources s on s.id=v.source_id
 where r.id=p_request and s.scope=r.scope and s.tenant=r.tenant and v.evidence_ref=r.evidence_ref
   and s.revoked_at is null and s.expires_at>statement_timestamp()
   and v.revoked_at is null and v.finding='verified' and v.verified_at<=statement_timestamp()
   and v.expires_at>statement_timestamp();
$$;
revoke all on function public.abraxas_recovery_evidence(uuid) from public,anon,authenticated,service_role;

create function public.abraxas_recovery_review(p_scope text,p_actor text,p_action text,p_id uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare
 request public.abraxas_owner_recovery_requests%rowtype;
 appointment uuid;
 evidence uuid;
begin
 if p_actor is null or p_scope is null or not ((p_scope='company' and p_actor ~ '^staff_[0-9a-f]{64}$') or
         (p_scope='customer' and p_actor ~ '^abx_ac_[0-9a-f]{32}$')) then
   return jsonb_build_object('ok',false,'code','denied');
 end if;
 if p_action='list' then
   return jsonb_build_object('ok',true,'requests',coalesce((
     select jsonb_agg(to_jsonb(result) order by result.created_at desc) from (
       select r.id,r.tenant,r.evidence_ref,r.created_at,r.expires_at,r.requester=p_actor as own_request,
        verified.id is not null as verified,
        case when r.canceled_at is not null then 'canceled'
             when r.expires_at<=statement_timestamp() then 'expired'
             when exists(select 1 from public.abraxas_recovery_decisions d where d.request_id=r.id and d.decision='reject') then 'rejected'
             when approvals.total>=2 then 'reviewed'
             else 'pending' end as status,
        approvals.total as approvals,
        exists(select 1 from public.abraxas_recovery_decisions d where d.request_id=r.id and d.actor=p_actor) as already_reviewed
       from public.abraxas_owner_recovery_requests r
       cross join lateral (select public.abraxas_recovery_evidence(r.id) id) verified
       cross join lateral (
         select count(distinct d.actor) total
         from public.abraxas_recovery_decisions d join public.abraxas_recovery_reviewers a on a.id=d.appointment_id
         where d.request_id=r.id and d.decision='approve' and d.evidence_id=verified.id
           and a.revoked_at is null and a.expires_at>statement_timestamp()
           and public.abraxas_recovery_reviewer_eligible(r.scope,r.tenant,d.actor)
       ) approvals
       where r.scope=p_scope and (r.requester=p_actor or (
         public.abraxas_recovery_reviewer_eligible(r.scope,r.tenant,p_actor) and exists(
           select 1 from public.abraxas_recovery_reviewers a where a.scope=r.scope and a.tenant=r.tenant and a.actor=p_actor
             and a.revoked_at is null and a.expires_at>statement_timestamp()
         ))) order by r.created_at desc,r.id desc limit 50
     ) result
   ),'[]'::jsonb));
 end if;
 if p_action not in ('approve','reject') then return jsonb_build_object('ok',false,'code','denied'); end if;
 -- Match the existing membership mutation locks before evaluating eligibility.
 select * into request from public.abraxas_owner_recovery_requests where id=p_id and scope=p_scope;
 if not found or request.requester=p_actor then return jsonb_build_object('ok',false,'code','denied'); end if;
 if p_scope='company' then
   perform pg_advisory_xact_lock(hashtextextended('abraxas:workforce:mutations',0));
   perform 1 from public.abraxas_workforce_grants where identity_id=p_actor for share;
 else
   perform pg_advisory_xact_lock(hashtextextended('abraxas_partner_team:'||request.tenant,0));
   perform 1 from public.abraxas_accounts where account_id=p_actor for share;
 end if;
 select * into request from public.abraxas_owner_recovery_requests where id=p_id and scope=p_scope for update;
 if not found or request.requester=p_actor or not public.abraxas_recovery_reviewer_eligible(p_scope,request.tenant,p_actor) then
   return jsonb_build_object('ok',false,'code','denied');
 end if;
 select a.id into appointment from public.abraxas_recovery_reviewers a where a.scope=p_scope
   and a.tenant=request.tenant and a.actor=p_actor and a.revoked_at is null and a.expires_at>clock_timestamp()
   order by a.expires_at desc,a.id limit 1 for share;
 if appointment is null then return jsonb_build_object('ok',false,'code','denied'); end if;
 if request.canceled_at is not null or request.expires_at<=clock_timestamp()
   or exists(select 1 from public.abraxas_recovery_decisions where request_id=p_id and (actor=p_actor or decision='reject'))
 then return jsonb_build_object('ok',false,'code','recovery_unavailable'); end if;
 evidence:=public.abraxas_recovery_evidence(p_id);
 if p_action='approve' and evidence is null then
   return jsonb_build_object('ok',false,'code','evidence_unverified');
 end if;
 if evidence is not null then
   perform 1 from public.abraxas_recovery_verifications v join public.abraxas_recovery_evidence_sources s on s.id=v.source_id
     where v.id=evidence and v.revoked_at is null and s.revoked_at is null
       and v.expires_at>clock_timestamp() and s.expires_at>clock_timestamp() for share of v,s;
   if not found then return jsonb_build_object('ok',false,'code','evidence_unverified'); end if;
 end if;
 insert into public.abraxas_recovery_decisions(request_id,appointment_id,actor,evidence_id,decision)
   values(p_id,appointment,p_actor,evidence,p_action);
 return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.abraxas_recovery_review(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.abraxas_recovery_review(text,text,text,uuid) to service_role;
commit;
