# Institutional Launchpad writer release and migration review

## Operator-only integration

This integration makes the existing preflight available from protected `main` after the workflow receives separate merge approval. It leaves the application writer routing and migration registry unchanged. The catalog probe connects through the existing institutional resolver using the approved intended writer binding. The deployed application's selection of that writer is a separate release check. Inspect the existing Vercel Git automation before approving any merge to `main`, since the preflight workflow itself has no deployment steps.

Preserve #1058 and #1059 during review. If this integration lands first, compare and reconcile these paths on the foundation branch before approving it, and retire the superseded stacked operator PR after confirming the same workflow and tests are present. Do not merge both operator PRs independently. The authority-lock SQL is used by the disposable test; any live application or grant requires separate review.

## Observed Production state

The #1045 read-only run connected through the institutional readiness pool. All three harness relations were absent from its catalog. The generic writer pool was unconfigured. Native account relations were readable over PostgREST. Production was restored to `eb9bc858b7fffea2c19a4032d99e005f3f327141` and the diagnostic returned 404.

The separate foundation writer correction uses the same validated institutional pool as readiness for the three harness writes and receipt readback when no existing direct writer is configured. It retains the existing application lookup, activity storage, and Passport/native persistence. The institutional transaction checks the application, partner, policy version, and environment before writing. The receipt read stays application- and partner-scoped and the existing verifier still validates the signature and issuer policy.

## Preflight before any apply approval

### GitHub Actions operator entry point

GitHub reported `main` unprotected when this integration was prepared. A repository administrator must first verify or establish active protection on `main` through [branch rules](https://github.com/worldlabsprotocol-ux/abraxas-app/settings/branches) or an active ruleset. Require reviewed pull requests and the relevant CI checks for workflow changes. The workflow refuses an unprotected ref even if an environment and its secrets already exist.

After the workflow is separately approved and present on protected `main`, configure [the repository's Environments settings](https://github.com/worldlabsprotocol-ux/abraxas-app/settings/environments):

1. Create `production-institutional-readonly`. Require an independent named reviewer or reviewer team, enable **Prevent self-review**, disable administrator bypass, and allow only the `main` branch. Verify the repository plan supports enforced reviewers. Keep the code and workflow on review-protected `main`. Until these controls are proven, leave the environment disabled and empty of secrets.
2. Set the repository variable `ABRAXAS_MAIN_PREFLIGHT_OPERATOR_IDS` to a JSON array of authorized GitHub numeric account IDs represented as strings, for example `["12345","67890"]`. GitHub records the dispatch actor and the separate environment approval. Use a new dispatch for retries.
3. Set the environment variables `ABRAXAS_PREFLIGHT_EXPECTED_DATABASE`, `ABRAXAS_PREFLIGHT_EXPECTED_ROLE`, `ABRAXAS_PREFLIGHT_APPLICATION_ID`, `ABRAXAS_PREFLIGHT_PARTNER_ID`, `ABRAXAS_SOVEREIGN_DATABASE_ID`, `ABRAXAS_MAIN_PREFLIGHT_PG_ENDPOINT` (exact DNS host and port), `ABRAXAS_POSTGREST_URL` (approved HTTPS origin), and `ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_ROLE` from independent Production configuration and the approved sandbox inventory. Operators cannot override them at dispatch.
4. With separate approval, supply environment-only secrets `ABRAXAS_MAIN_PREFLIGHT_WRITER_URL` and `ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_READ_KEY` through the approved secret-management process. The URL must connect to the exact runtime writer login and role with TLS hostname verification and no URL parameters. Use a scoped, signed provisioning reader JWT accepted by the existing PostgREST adapter and independently verify its application/tenant read scope. A general service-role key, migration administrator, or issuer credential is ineligible. If such a provisioning reader is unavailable, keep the workflow disabled. Vercel settings are not injected automatically.
5. Confirm the existing institutional PostgreSQL TLS endpoint and provisioning HTTPS origin are reachable from the selected GitHub-hosted runner through approved ingress. If Production is private or requires fixed egress that this runner cannot satisfy, stop and obtain separate approval to use an existing authorized runner with the required network path. Do not broaden database ingress. Set `ABRAXAS_MAIN_PREFLIGHT_ENABLED=true` in the protected environment only after all prerequisites pass.

An allowlisted operator then selects **MAIN institutional writer preflight → Run workflow → main** in Actions, followed by independent environment approval. No command or database input is accepted. A single concurrency group prevents overlapping runs. The only application output is a fixed result code. Raw preflight output and process errors stay out of Actions logs and artifacts. `migration_159_relations_absent` is a blocked result for a separate reviewed apply decision. Remove the enable variable to disable subsequent runs.

### Existing operator command

Run the existing readiness CLI from an approved operator runner with the deployed institutional configuration injected directly into the process by the existing secret store. Use the reviewed candidate checkout and its lockfile-installed dependencies:

```sh
node --conditions=react-server --import tsx scripts/operations/verify-sovereign-authority-store-readiness.ts
```

The runner must supply `ABRAXAS_PREFLIGHT_EXPECTED_DATABASE` and `ABRAXAS_PREFLIGHT_EXPECTED_ROLE` from the approved Production binding inventory, plus `ABRAXAS_PREFLIGHT_APPLICATION_ID` and `ABRAXAS_PREFLIGHT_PARTNER_ID` for the independently authorized sandbox. Confirm the runner injection is bound to the actual Production configuration, since database and role names alone do not uniquely identify a server. The CLI refuses to proceed if the institutional harness writer is not selected. It performs parameterized reads and catalog checks in a read-only transaction and rolls it back. Keep its database and role identifiers in restricted operator records. It never invokes the locking RPC, executes a write to test RLS, or exports a receipt.

An exit status of 2 reports an incomplete or blocked preflight, including `migration_159_relations_absent` when authority agrees and the three harness relations are missing. Use that result with the reviewed operator preflight to bind the three-table supplement and the separate lock grant to the verified target. `ready` establishes the checked writer catalog and authority agreement only. A runtime with applicable write RLS needs separately authorized policy validation. Neither result authorizes migration application, execution, or release.

- Connect only to the institutional database used by `getSovereignStagingPgPool`. Record the effective writer role, database identity, TLS policy, migration operator, current backups, and live deployment rollback target through existing authorized tooling. Database labels alone are insufficient. Keep the connection string private.
- Verify `public.partners(partner_id text)` and `public.partner_launchpad_applications(id uuid)` exist with unique referenced keys. Verify the runtime role can query the latter by `id, partner_id, policy_id, policy_version, environment, status, authority_source_revision`. Verify `gen_random_uuid()` is available. Confirm the existing authorized provisioning path creates the same tenant-bound application and partner on this target. The #1045 diagnostic did not check parent tables or their rows. Missing or divergent parent identity is a release blocker.
- Verify all three target relations are absent, or that all three match the reviewed definitions on a repeat execution. Stop on a partial or incompatible definition, different owner, orphan dependency, or apply race. Confirm CREATE and REFERENCES for the operator, expected schema USAGE for the runtime role, and RLS behavior under the runtime role. An RLS-bound runtime role with no approved applicable policy is a blocker. Preserve RLS and do not add BYPASSRLS or broaden role membership.
- Verify the separate existing trust-execution link `public.partner_launchpad_signed_receipts` remains bound to `decision_receipts`. Do not confuse that link with the denormalized harness table.

## Exact apply scope for a separately approved artifact

Source is [the existing migration 159 Launchpad supplement](../scripts/operations/migration-159-launchpad-harness-persistence-supplement.sql), SHA-256 `0e8865b0ca7b04949929a5f674bf0cdd5bce450c2096e4bb7e2e81ee4936c758` as reviewed. Its table definitions and indexes match the corresponding three statements in migration 159. Prepare a target-specific artifact with the verified role before approval. Keep the original order and one transaction:

1. Retain the supplement's three CREATE TABLE / CREATE INDEX pairs, the three ENABLE ROW LEVEL SECURITY statements, and its PUBLIC, anon, and authenticated revocations. In order, create verification requests (unique idempotency key, status constraint, application and partner FKs), harness receipts (unique receipt ID, request FK with SET NULL, application and partner FKs), then usage events (application FK). Keep all three application/created-at indexes and inline uniqueness constraints.
2. Replace the supplement's blanket conditional CRUD block for postgres and service_role with the following exact privileges for the verified institutional writer only, if effective rights are missing. Use the role as an identifier from trusted operator configuration. Do not execute with a placeholder.

   | Relation | Required rights for the reviewed code |
   |---|---|
   | partner_launchpad_verification_requests | INSERT (application_id, partner_id, policy_id, policy_version, scenario_id, idempotency_key, status), UPDATE (status), SELECT (id, idempotency_key, status, scenario_id) |
   | partner_launchpad_harness_receipts | INSERT (verification_request_id, receipt_id, application_id, partner_id, policy_id, policy_version, public_payload, signature, expires_at), SELECT (verification_request_id, receipt_id, application_id, partner_id, policy_id, policy_version, public_payload, signature, expires_at, revoked_at) |
   | partner_launchpad_usage_events | INSERT (application_id, partner_id, event_kind, metadata) |

3. Before COMMIT, assert the three exact definitions, foreign keys and delete actions, unique keys, supporting indexes, RLS, no effective public/client-role access, and the listed effective writer rights. Include inherited and column-level rights in the denial check. A nullable or missing expected object, incompatible existing object, or unexpected grant aborts the whole transaction. The original supplement's IF NOT EXISTS makes repeated application possible only after this compatibility check. Do not register a full migration 159 run for this supplement alone.
4. Verify again from the deployed runtime role after commit, using catalog reads and readiness only. Stop before any live write. Keep the migration approval separate from code merge, deployment, and sandbox acceptance. No schema mutation is authorized by this PR.

## Release and rollback

- Separately approve the exact reviewed writer commit, the rehearsed target-specific schema artifact, and the release window. Apply only the three-table slice after prerequisite and rollback review. Deploy the writer by normal CI and deployment controls. The diagnostic flag must remain absent and its public route must return 404.
- If readiness or tenant verification fails, restore the accepted deployment `eb9bc858b7fffea2c19a4032d99e005f3f327141` via Vercel. A failed pre-COMMIT assertion rolls back the SQL. Once committed, leave the additive tables in place pending a separately approved recovery decision. Do not drop tables with data as a release rollback.
- Use a separately authorized, single real sandbox only after persistent native account acceptance, institutional parent-row placement, issuer authority, scoped writer readiness, and independent receipt verification are all ready.

## Separate native-account acceptance

The PostgREST HEAD reads did not establish challenge insert or atomic consumption, wallet/account persistence, session insert or validation, or a refresh surviving the same session. Confirm the existing privileged service path can execute the native challenge and session RPCs and that the cookie validates after refresh/new server handling, with no memory fallback. Repeat sign-in only under a separate authorized acceptance. Keep the ephemeral wallet path and PR #1044 independent.

### Transactional authority and retry supplement

The integration branch requires the separately reviewed institutional [authority-lock SQL](../scripts/operations/launchpad-harness-authority-lock.sql) after the mirror and three-table supplement. The row-lock function holds a shared lock on the matching active sandbox mirror through the receipt transaction. It blocks concurrent updates to the checked row and rejects a mirror already suspended or at a different revision. This establishes ordering in the institutional database. An unpropagated change in the authoritative provisioning store still requires an explicit continuity contract.

Verify the definer and fixed search path, confirm the institutional runtime has only the specifically approved EXECUTE right on the helper, and verify PUBLIC and client roles cannot call it. The SQL artifact does not grant access to a writer. Do not substitute a broader role, table UPDATE grant, or an unlocked query if this prerequisite is unavailable.

A retry of the same request and receipt writes neither a second usage event nor a second activity event. The writer accepts the persisted receipt only if its request, tenant, policy, payload, and signature agree. Rehearse authorization changes racing with persistence and concurrent receipt retry before any release approval.

### Configuration handoff for run 53136653700

Run 2 passed the operator and enable gates. Its GitHub job environment showed all ten inputs below empty. The workflow at the run's MAIN commit maps each name as documented below. Empty injection establishes that the run received no value. It does not establish that the underlying configuration or credential does not exist. No existing credential was available for verification in this execution.

| GitHub environment input | Source to verify before entering it |
| --- | --- |
| `ABRAXAS_PREFLIGHT_EXPECTED_DATABASE` | Database name from the approved institutional PostgreSQL runtime inventory, cross-checked with `current_database()` through authorized read-only access. |
| `ABRAXAS_PREFLIGHT_EXPECTED_ROLE` | Effective writer login from the same inventory, cross-checked against both `session_user` and `current_user`. |
| `ABRAXAS_MAIN_PREFLIGHT_PG_ENDPOINT` | DNS hostname and explicit port of the approved Production institutional writer endpoint, verified independently of the secret URL. |
| `ABRAXAS_SOVEREIGN_DATABASE_ID` | Explicit database identity configured for the institutional runtime. Use the actual deployment setting, which can differ from the PostgreSQL database name. |
| `ABRAXAS_PREFLIGHT_APPLICATION_ID` | Active sandbox application ID from the independently approved MAIN preflight inventory. |
| `ABRAXAS_PREFLIGHT_PARTNER_ID` | Partner on that same sandbox's authorized provisioning record. Verify the application, partner, policy, environment, and source revision agree with its institutional projection. |
| `ABRAXAS_POSTGREST_URL` | Approved MAIN provisioning PostgREST HTTPS origin used by the Production application lookup. |
| `ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_ROLE` | Dedicated read role from the existing provisioning access policy. Verify the reader credential's role and application scope against that policy. |
| `ABRAXAS_MAIN_PREFLIGHT_WRITER_URL` | Protected secret from the institutional database credential owner, authorized for the protected runner and the exact runtime writer login. |
| `ABRAXAS_MAIN_PREFLIGHT_PROVISIONING_READ_KEY` | Protected secret from the provisioning credential owner, scoped to reads for the approved application and partner. A service-role key is ineligible. |

Configure these together in [production-institutional-readonly](https://github.com/worldlabsprotocol-ux/abraxas-app/settings/environments), with connection and read credentials entered only as environment secrets. Leave execution gated if any value or runner access cannot be verified through the existing owners. Once verified, launch a fresh [MAIN writer preflight](https://github.com/worldlabsprotocol-ux/abraxas-app/actions/workflows/main-institutional-preflight.yml) on protected `main`. Do not rerun the failed attempt or copy a Preview or Production service-role secret.
