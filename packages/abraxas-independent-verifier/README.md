# @abraxas/independent-verifier

Standalone cryptographic verification for Abraxas signed receipts and issuer authority statements.

Use this when your application must **enforce permit, deny, or indeterminate** from policy-bound trust decisions—not when a wallet signature alone is enough to authorize an institutional action.

Designed for **third-party relying parties** — no Abraxas application backend, Supabase, or PostgREST required.

## Integrator workflow

1. Obtain and pin a `abraxas_trust_anchor_bundle` document out-of-band.
2. Verify `abraxas_issuer_authority_statement` signatures against the pinned anchor public key.
3. Verify receipt Ed25519 signatures against keys authorized in the statement.
4. For **current acceptability**, verify a signed `abraxas_signed_receipt_status_statement` from a status signer listed in the issuer authority statement (unsigned JSON is rejected).

## Install (external apps)

```bash
npm install ./abraxas-independent-verifier-0.1.1.tgz
```

Build tarball from source: `npm run build831:pack-verifier` (repo root). Verify checksum: `artifacts/npm/*.sha256`.

Registry publish is founder-gated — see [DISTRIBUTION.md](./DISTRIBUTION.md).

## Examples in Abraxas repo

`examples/integration-first-relying-party/`, `examples/external-node-partner/`, `examples/independent-sias-verifier/` (CLI).

## Experimental hybrid verifier fixture prototype

This source-only prototype is intentionally excluded from the package exports and production application. It requires Node.js 24.6 or later with OpenSSL ML-DSA support. Run the fixture suite and benchmark from the repository root.

```sh
npx vitest run packages/abraxas-independent-verifier/src
node --expose-gc --import tsx packages/abraxas-independent-verifier/test/experimentalHybrid.bench.ts
```

The experimental verifier accepts sandbox artifacts only. Its caller supplies the complete context, root public keys, exact policy-body digest, minimum acceptable policy epoch (as an exact pin), one verification time, and the expected challenge nonce out of band. Both Ed25519 and ML-DSA-65 must verify on each policy, issuer authority, receipt, and supplied status artifact. Canonical wire bytes are mandatory. The policy authorizes distinct authority and status key pairs. The authority authorizes a distinct receipt key pair for its validity window.

The current result is acceptable only with fresh authenticated active status. Missing or stale status is indeterminate. An authenticated revocation is rejected even after its freshness window. Offline verification cannot discover later revocations or a new policy. A relying party has to update its pins monotonically and atomically consume a challenge for a state-changing action. This prototype matches the expected challenge and performs no stateful replay consumption. It does not accept expired historical artifacts or establish pre-compromise time evidence.

Existing historical receipts remain legacy classical and use the existing verifier. There is no legacy fallback or upgrade of their security classification in the experimental path. Governance ceremonies, root rotation, production custody and historical timestamping are outside this fixture prototype.

### Phase 2A succession fixture

The source-only succession verifier accepts a canonical chain of up to 16 consecutive sandbox transitions. Each transition binds the exact previous and successor policy digests and epochs, the scoped context, root fingerprints, an approval ID, and its activation window. Three role-separated hybrid signatures are required: current root authorization, independently pinned governance approval, and successor proof of possession. The successor policy must independently verify against its digest and successor root. An expired transition requires a fresh, independently authenticated checkpoint for catch-up.

The exact predecessor policy must also be authenticated and active at the transition activation time and the execution clock. Phase 2A does not treat a signed transition as historical proof of committed execution. Offline clients that miss the approval window require a fresh trusted checkpoint, or a future separately authenticated historical commit proof. Neither path extends the approval window.

The PostgreSQL test fixture follows the sovereign registry's approval-consumption and continuity pattern without using a live registry or migration. It commits the exact previous-pin compare-and-swap and uniquely consumes all approvals in one transaction. The relying party must authenticate and retain the current pin **and consumed approval ledger** outside the database restore domain. A database value alone cannot prove freshness. Reads fail closed on missing, stale, conflicting, or unsynchronized state. Recovery restores from the trusted checkpoint and does not accept an older or conflicting checkpoint over a newer stored pin. The test models that external trust as a fixture input. A durable independent checkpoint issuer, refresh protocol and governed root recovery remain outside Phase 2A.

The verifier tests run with the existing verifier suite. The PostgreSQL test runs in the existing disposable PostgreSQL CI job. It rejects non-loopback database URLs. No package exports, live routes, signer integrations, custody, status publisher, or production migrations are added.

### Phase 2B checkpoint and recovery fixture

A portable checkpoint binds its version, suite, policy pin and approval ledger, exact external floor, succession proof, root fingerprints, and short validity window. Both suite signatures are required from the current authority root and separately pinned governance. The experimental verifier validates the policy and the supplied succession proof entirely offline.

The relying party must obtain its initial pin and governance keys independently. It must also authenticate and retain its current floor and approval ledger outside the PostgreSQL restore domain. A lost or stale local database cannot establish the floor. A refreshed checkpoint may restore only the exact independently authenticated floor without a chain, including after the original transition approval expires. Advancing from a lower floor still requires the full authorized, unexpired succession chain. If the independent floor is also unavailable, recovery fails closed.

The disposable PostgreSQL fixture accepts checkpoint candidates through the verifier, then reuses the Phase 2A compare-and-swap transaction for advancement and authenticated pin and ledger installation for recovery. Conflicting candidates cannot both advance the same stored pin. A candidate with a higher epoch still loses if its starting pin has already been superseded. Independent stores still need a governance process that prevents equivocation and distributes a common monotonic floor. An air-gapped relying party can authenticate evidence within its signed validity window. The verifier explicitly returns `currentAuthority: "indeterminate"` on success. A valid time window or matching local pin cannot reveal an unseen successor or revocation or prove that an unobserved transition committed. No hosted checkpoint issuer, timestamping, custody, status publisher, or production route is provided.

### Phase 2C checkpoint distribution fixture

The transport carries two portable canonical artifacts: the Phase 2B checkpoint and an optional, separately pinned hybrid freshness attestation. The checkpoint binds issuer, tenant, audience, sandbox environment, policy digest and epoch, root fingerprints, validity window, approval ledger, and succession proof. The attestation binds the hash of those exact checkpoint bytes, a relying-party-generated 32-byte nonce and request time, the witness observation and expiration times, and the observed active or revoked state. The experimental freshness witness must have distinct keys from governance, all authority roots in the authenticated chain, and its policies' authority and status roles. A production witness enrollment process would also need to enforce role separation for keys outside the supplied evidence.

Authentication is offline and transport-independent. A checkpoint can authenticate without the attestation, but freshness is indeterminate. The relying party supplies an explicit maximum request-to-expiration window, capped at 30 seconds in this fixture. The witness observation must fall between the request and verification times. A valid fresh attestation records what the pinned witness observed for that specific challenge, with no guarantee about changes after the observation or evidence the witness has not seen. This is not a live witness, status service, or production authorization API.

In disposable PostgreSQL, a fresh active delivery can be retained atomically with the exact predecessor compare-and-swap and approval consumption. The fixture binds retention to a unique challenge, stores the authenticated bytes, and rolls all changes back on interruption. Stale backup recovery requires the independently retained floor and approval ledger, a matching checkpoint, and a new in-memory challenge with a fresh attestation. Pending challenges must never be restored from backups. Missing witness evidence, a revoked observation, or a losing checkpoint never enables retention. The fixture records an authenticated revocation durably against the exact scoped pin. An older active attestation cannot clear it, even with an unused challenge. Recovery from loss of this revocation state requires a fresh unique challenge and a witness with an independently maintained, up-to-date revocation view. The test database is not an independent witness or an anti-equivocation service. No relying-party action is executed.

Run the verifier suite and disposable PostgreSQL succession job as before. To repeat the distribution benchmark on Node 24, run from the repository root:

```sh
node --expose-gc --import tsx packages/abraxas-independent-verifier/test/experimentalCheckpointDistribution.bench.ts
```

### Phase 2D witness accountability fixture

A versioned witness observation binds the authenticated checkpoint wire digest, policy digest and epoch, issuer/tenant/audience/environment/policy scope, observed revocation state, witness identity and sequence, and the challenge and observation times. The witness also binds the digest of a separate hybrid committed-state attestation. The disposable fixture records a checkpoint revision in the same transaction as the Phase 2A pin and approval update. A separate fixture attestor signs the checkpoint and revision read from committed storage. Its independently pinned keys are distinct from the witness, governance, and authenticated root, authority and status roles in the supplied checkpoint and succession chain.

Two signed observations are the portable conflict proof. The offline verifier authenticates them using the independently pinned witness and scope. Each sequence names one exact checkpoint and one exact committed-state envelope. Changing either signed digest or the claimed policy state at that sequence is conflict evidence. A retry may change the challenge nonce and timestamps while keeping those commitments fixed. A refreshed checkpoint or reissued committed-state envelope requires a new sequence. Revoked-to-active regression for the same policy is detectable across increasing sequences. A witness can sign a false claim, so conflict evidence authenticates the contradiction independently of whether either claim has matching committed-state evidence.

The disposable database fixture demonstrates atomic sequence allocation, retained signed bytes and checkpoint evidence, and refusal of replay, sequence rollback and older committed revisions. The relying party must retain its high-water mark and any conflict evidence outside the database restore domain. Missing or restored state fails closed against that mark. The independent verifier requires a separately provided minimum committed revision. It reports current authority as indeterminate even when both attestations verify.

Real deployment still needs a governed source of committed-state attestations and revision floors, independent retention and sharing of conflict evidence, controls against attestor and witness collusion, and a protocol to handle missing or unseen observations. Neither the database nor the witness alone proves completeness, and the fixture runs no issuance, wallet action or public service.
