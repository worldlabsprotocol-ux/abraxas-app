import type { Pool } from "pg";
import {
  agreeInstitutionalAuthority,
  institutionalAuthorityFromLaunchpad,
} from "@/lib/partner/trustExecution/institutionalAuthorityBinding";

const catalogSql = `
  with requirements(name, operations) as (values
    ('partners', 'SELECT:partner_id'),
    ('partner_launchpad_applications', 'SELECT:id,partner_id,policy_id,policy_version,environment,status,authority_source_revision'),
    ('partner_launchpad_signed_receipts', ''),
    ('partner_launchpad_verification_requests', 'SELECT:id,idempotency_key,status,scenario_id,application_id,partner_id,policy_id,policy_version;INSERT:application_id,partner_id,policy_id,policy_version,scenario_id,idempotency_key,status;UPDATE:status'),
    ('partner_launchpad_harness_receipts', 'SELECT:verification_request_id,receipt_id,application_id,partner_id,policy_id,policy_version,public_payload,signature,expires_at,revoked_at;INSERT:verification_request_id,receipt_id,application_id,partner_id,policy_id,policy_version,public_payload,signature,expires_at'),
    ('partner_launchpad_usage_events', 'INSERT:application_id,partner_id,event_kind,metadata')
  )
  select name, c.relkind in ('r','p') as present, c.relrowsecurity as rls_enabled,
    case when c.relkind in ('r','p') then row_security_active(c.oid) end as rls_applies,
    not exists (
      select 1 from unnest(string_to_array(operations, ';')) as requirement(spec)
      cross join lateral unnest(string_to_array(split_part(spec, ':', 2), ',')) as required(col)
      left join pg_attribute a on a.attrelid = c.oid and a.attname = col and a.attnum > 0 and not a.attisdropped
      where a.attnum is null or not has_column_privilege(c.oid, a.attnum, split_part(spec, ':', 1))
    ) as rights,
    case when name in ('partners', 'partner_launchpad_applications') then exists (
      select 1 from pg_index i join pg_attribute a on a.attrelid = c.oid
      where i.indrelid = c.oid and i.indisunique and i.indisvalid and i.indimmediate
        and i.indnkeyatts = 1 and i.indkey[0] = a.attnum and i.indpred is null
        and a.attname = case when name = 'partners' then 'partner_id' else 'id' end
        and a.atttypid = case when name = 'partners' then 'text'::regtype else 'uuid'::regtype end
    ) when name = 'partner_launchpad_signed_receipts' then exists (
      select 1 from pg_constraint k
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'receipt_id'
      join pg_attribute d on d.attrelid = k.confrelid and d.attname = 'id'
      where k.conrelid = c.oid and k.contype = 'f' and k.convalidated
        and k.confrelid = to_regclass('public.decision_receipts')
        and k.conkey = array[a.attnum] and k.confkey = array[d.attnum]
    ) else null end as parent_key,
    exists (
      select 1 from pg_roles r where r.rolname in ('anon', 'authenticated') and (
        has_table_privilege(r.oid, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
        or has_any_column_privilege(r.oid, c.oid, 'SELECT, INSERT, UPDATE, REFERENCES')
      )
    ) as client_access
  from requirements left join pg_class c on c.oid = to_regclass('public.' || name)
  order by name`;

type CatalogRow = {
  name: string;
  present: boolean | null;
  rls_enabled: boolean | null;
  rls_applies: boolean | null;
  rights: boolean;
  parent_key: boolean | null;
  client_access: boolean;
};

type Input = { database: string; role: string; applicationId: string; partnerId: string };

export async function inspectWriter(
  pool: Pick<Pool, "connect">,
  input: Input,
  loadProvisioning: () => Promise<Parameters<typeof institutionalAuthorityFromLaunchpad>[0]>,
) {
  const client = await pool.connect();
  try {
    await client.query("begin read only");
    await client.query("set local search_path = pg_catalog");
    await client.query("set local statement_timeout = '10s'");
    const { rows: [identity] } = await client.query<{
      database: string; current_role: string; login_role: string;
      schema_usage: boolean; uuid_function: boolean; elevated_role: boolean;
    }>(`select current_database() as database, current_user as current_role, session_user as login_role,
      has_schema_privilege('public','USAGE') as schema_usage,
      has_function_privilege(to_regprocedure('pg_catalog.gen_random_uuid()'), 'EXECUTE') as uuid_function,
      exists (select 1 from pg_roles r where pg_has_role(session_user, r.oid, 'MEMBER')
        and (r.rolsuper or r.rolcreaterole or r.rolcreatedb or r.rolreplication)) as elevated_role`);
    if (!identity || identity.database !== input.database ||
        identity.current_role !== input.role || identity.login_role !== input.role) {
      return { result: "unexpected_database_or_role", identity };
    }
    if (identity.elevated_role) return { result: "elevated_writer_role_denied" };
    const { rows: relations } = await client.query<CatalogRow>(catalogSql);
    const prerequisites = relations.filter((row) => !row.name.startsWith("partner_launchpad_") ||
      row.name === "partner_launchpad_applications" || row.name === "partner_launchpad_signed_receipts");
    const harness = relations.filter((row) => !prerequisites.includes(row));
    const report = { identity, relations };
    if (!identity.schema_usage || !identity.uuid_function || prerequisites.some((row) => !row.present || row.parent_key === false)) {
      return { result: "migration_prerequisites_missing", ...report };
    }
    if (prerequisites.some((row) => !row.rights)) return { result: "runtime_privileges_missing", ...report };

    const source = institutionalAuthorityFromLaunchpad(await loadProvisioning());
    if (!source) return { result: "institutional_authority_missing", ...report };
    if (source.applicationId !== input.applicationId || source.partnerId !== input.partnerId) {
      return { result: "institutional_authority_mismatch", ...report };
    }
    if (source.status !== "active") return { result: "application_inactive", ...report };
    const { rows: [projection] } = await client.query<{
      id: string; partner_id: string; policy_id: string; policy_version: number;
      environment: string; status: string; updated_at: string; parent_visible: boolean;
    }>(`select a.id, a.partner_id, a.policy_id, a.policy_version, a.environment, a.status,
        a.authority_source_revision::text as updated_at,
        exists (select 1 from public.partners p where p.partner_id = a.partner_id) as parent_visible
      from public.partner_launchpad_applications a
      where a.id = $1::uuid and a.partner_id = $2`, [input.applicationId, input.partnerId]);
    if (!projection || !projection.parent_visible) {
      return {
        result: prerequisites.some((row) => row.rls_applies) ? "authority_or_parent_hidden_by_rls" : "authority_or_parent_missing",
        ...report,
      };
    }
    if (projection.status !== "active") return { result: "application_inactive", ...report };
    const agreement = agreeInstitutionalAuthority({ source, sovereign: institutionalAuthorityFromLaunchpad(projection) });
    if (!agreement.ok) return { result: agreement.code, ...report };

    const { rows: [lock] } = await client.query<{ present: boolean; can_execute: boolean; protected: boolean }>(
      `select p.oid is not null as present, coalesce(has_function_privilege(p.oid,'EXECUTE'),false) as can_execute,
        coalesce(p.prosecdef and p.proconfig @> array['search_path=pg_catalog']
          and not exists (select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x
            where x.grantee = 0 and x.privilege_type = 'EXECUTE')
          and not exists (select 1 from pg_roles r where r.rolname in ('anon','authenticated','service_role')
            and has_function_privilege(r.oid,p.oid,'EXECUTE')),false) as protected
       from (select to_regprocedure('public.abraxas_lock_launchpad_harness_authority(uuid,text,text,integer,timestamptz)') as oid) f
       left join pg_proc p on p.oid = f.oid`,
    );
    const authority = { agreed: true, environment: source.environment, policy_version: source.policyVersion, source_revision: source.sourceRevision };
    const bound = { ...report, authority, lock };
    if (harness.every((row) => !row.present)) return { result: "migration_159_relations_absent", ...bound };
    if (harness.some((row) => !row.present || !row.rls_enabled)) return { result: "harness_schema_incomplete_or_unprotected", ...bound };
    if (harness.some((row) => row.client_access)) return { result: "client_privilege_detected", ...bound };
    if (harness.some((row) => !row.rights) || !lock?.can_execute) return { result: "runtime_privileges_missing", ...bound };
    if (!lock.protected) return { result: "lock_configuration_unverified", ...bound };
    if (harness.some((row) => row.rls_applies)) return { result: "writer_rls_requires_authorized_validation", ...bound };
    return { result: "ready", ...bound };
  } catch (error) {
    return { result: (error as { code?: string } | null)?.code === "42501" ? "runtime_privileges_missing" : "preflight_unavailable" };
  } finally {
    try {
      await client.query("rollback");
    } finally {
      client.release();
    }
  }
}
