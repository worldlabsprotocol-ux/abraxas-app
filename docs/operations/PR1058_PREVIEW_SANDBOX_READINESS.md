# Preview sandbox readiness

The protected Preview for commit `70260a3` redirects unauthenticated requests to its identity endpoint. The screenshot's sandbox warning establishes that the browser did not receive a ready transaction-store result. It does not establish whether Preview has a missing binding, a connection failure, or missing schema. The binding has not been changed.

The homepage uses the existing readiness check and leaves setup disabled until wallet-challenge and receipt persistence checks pass. It offers a retry and a route to existing applications. Database connection errors are redacted in the public readiness report.

On the immutable, isolated Preview for the release head, use an authorized Vercel session to inspect `/api/sovereign/health`. In `trust_execution_store`, check `configured`, `hybrid_binding_ok`, and `postgres_ping` before inspecting the individual challenge and receipt schema booleans. If these prerequisites pass, verify `scoped_challenge_store_ready` and `sandbox_receipt_persistence_ready`. This describes the investigation before the release strategy changed. See the Production-first decision below for the current test and deployment gates.

## Redesigned Preview access check

GitHub deployment 9003945708 identifies commit `155929d119f864865da0d26561f859e96320d02f` at [its immutable Vercel Preview](https://abraxas-e9oyeje6g-worldlabsprotocol-uxs-projects.vercel.app). Fresh Chromium contexts at 390px and 1440px received HTTP 302 to vercel.com for the homepage, Passport, verifier, Applications, Organizations, Launchpad, readiness report, and Preview identity endpoints. These results confirm the deployment protection boundary. They provide no evidence about product rendering or the failing database dependency.

## Production-first release decision

Hosted Preview is a UI-only review surface. Do not supply it with MAIN credentials or require an isolated hosted database for engineering. Exercise account onboarding, authorization, issuance, persistence, expiry and revocation with existing disposable PostgreSQL CI. A hosted Preview can check public UI when authorized. A Preview denial of stateful sandbox execution is expected.

The public Production health check on the existing deployment returned HTTP 200 and confirmed database identity, transaction binding, PostgreSQL connectivity, and scoped wallet challenges. It reported the Launchpad verification-request, harness-receipt, and usage-event checks false, and sandbox receipt persistence false. Those results identify the readiness failures. Catalog evidence under the actual writer role is still required to distinguish missing objects from privileges.

Before merge, use the existing authorized MAIN operator workflow to verify the writer target, role, RLS, application and policy binding, and all three Launchpad relations. Compare actual migration history and dependencies against the reviewed migration 159 and foundation migrations 160–165 using existing artifacts. Rehearse the exact applicable change set on disposable PostgreSQL. Require separate approval before any MAIN migration, merge, deployment, or scoped live write.

Record the current accepted Vercel deployment as the rollback target. After approved release, verify the exact deployed SHA, signed-out denial, and public database health through read-only checks. A live sandbox and independent receipt check require separately approved test records. Restore the previous accepted application deployment if release checks fail. Keep any schema rollback subject to its own reviewed runbook and approval.

### MAIN persistence follow-up

The public deployment identity reported `cf690bce3ebeb9cb7b39554b972341dc25f38f1f` as Production when checked. Verify the corresponding Vercel deployment remains the rollback target at release time.

The read-only MAIN writer workflow must confirm the actual database, login and effective role, and each Launchpad relation's catalog presence, effective privileges, and RLS before binding any migration. A false information-schema probe establishes that the relation was not visible to the readiness check. It cannot distinguish an absent table from a role or privilege mismatch.

If the three relations are confirmed absent, use the existing migration 159 Launchpad supplement and the reviewed rollback-by-default template after binding the verified operator and writer identities. If the relations exist, correct only the specific catalog-proven defect. The scoped verification-request retry now reads four additional columns: `application_id`, `partner_id`, `policy_id`, and `policy_version`. Include those columns in the verified writer's existing column-level SELECT grant and pre-commit assertions if absent. Retain client denials, RLS, idempotency uniqueness, and the authorization lock. No permission or migration change is authorized by this document.
