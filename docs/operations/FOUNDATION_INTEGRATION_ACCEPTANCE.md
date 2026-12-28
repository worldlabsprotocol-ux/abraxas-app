# Foundation integration acceptance

Use an isolated environment with hosted PostgreSQL, separate OAuth and wallet test identities, the existing persistence adapters, and an independently pinned test issuer. Never copy Production credentials or grants to the test target.

## Dependency and review order

1. The integration branch includes #1049, #1051 and #1052, plus the #1050 and #1053 changes. Review these as one candidate. If releasing individual drafts instead, land #1049 first, #1051 before #1052, and reconcile #1050 and #1053 against the integrated tree before merging anything twice. Keep #1044 independently gated.
2. Validate the existing native account schema and membership role enforcement before testing customer invitations from migration 160. Validate the workforce database and registered Google identity binding before testing migration 161. These migrations have separate authority tables and neither depends on the other.
3. Verify the institutional runtime identity, existing parent partner and policy-bound application mirror, and role privileges before applying the reviewed migration 159 supplement. Establish commit-time authorization and single-effect retry behavior before promoting the writer. Run native session persistence and the first live sandbox separately after those gates.
4. For company Operations, grant the minimum workforce role and use the Partner Flow activity report from the Workforce section. Confirm the summary contains only counters and sample coverage. Test revocation on the same browser cookie and denial at legacy Admin, audit, and customer administration entry points as applicable.

## Owner succession and emergency recovery

Ordinary invitations, grants, and recovery attestations cannot change ownership. Do not use a valid wallet signature, a Google login, internal company membership, knowledge of identifiers, or an administrator assertion as sole ownership evidence.

- **Company handover.** In a separately authorized company change, verify the successor by a fresh Google session and independently match their workforce ID to the company's appointment record. Require two distinct authorized reviewers and retain the approval reference. An authorized custody operator may then add the successor and record the change in the same database transaction. Confirm the successor can independently exercise owner permissions before any departure or retirement change. The ordinary workforce API cannot retire an owner. Retirement or emergency revocation needs a reviewed operator procedure that preserves at least one verified active owner. Keep legacy emergency access until this has been rehearsed.
- **Customer handover.** Require the tenant's independently verified owner authorization and the successor's authenticated acceptance. Reuse existing tenant-bound provisioning and ownership evidence and record an independent reviewer determination. Abraxas workforce grants do not authorize tenant ownership. For an unavailable owner, proceed only when an approved external authority record can be matched to the same tenant and independently reviewed. Otherwise recovery remains denied.
- **Release gate.** The existing APIs intentionally keep owner changes closed. A future ownership mutation must lock the applicable ownership records, revalidate approvals at execution, record the audit event atomically, preserve an active owner, and reject duplicate approvals and retries. Rehearse a denied or expired approval, stale ownership state, and an interrupted transaction before accepting a transfer. Do not use this checklist as execution authority.

## Integration acceptance

- Customer owner and second native account complete invite, accept, operate, demote, and revoke on separate browser profiles. Verify the second account's existing session loses access and a different tenant cannot mutate the team.
- Company owner and second Google identity complete the separate workforce flow. An Operations grant can read aggregate activity only. An Auditor grant cannot mutate or read the Operations activity view. Confirm revocation on the existing cookie.
- Restart the runtime and confirm grants and native sessions survive. Restore the trust-critical records to a disposable target using the existing recovery procedure. Confirm the company can perform the check without the founder's machine.
- Compare the exact browser, API, and independent verifier outcomes for one receipt. With hosted UI unavailable, verify integrity, issuer, scope, and available status using portable evidence. Reject altered, revoked, or stale inputs and reject replay.
- Obtain separate authorization for each Production operation. A green fixture test, migration rehearsal, or branch check is not live acceptance.
