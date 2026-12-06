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
