# Founder Authorization: Sequential-Only Phantom Signing Diagnostic
## PR #1003 | Commit ae366191b159e2b11c130fd715aac8401380c959

**Date**: 2026-12-01 22:50 UTC  
**Authorization Type**: ONE sequential Phantom signing-only diagnostic  
**Scope**: Sequential probe only. Batch signing disabled. Upgrade execution disabled.

---

## Founder Authorization Statement

> **Founder authorization: ONE sequential Phantom signing-only diagnostic.**
> 
> **Commit**: ae366191b159e2b11c130fd715aac8401380c959  
> **Branch**: codex/devnet-step5-phantom-signing  
> **Environment**: Vercel Preview only.
> 
> Authorize up to eight inert Devnet Memo signatures with pre-authorized ComputeBudget (200,000 CU, zero priority fee).
> 
> Require exact message-byte preservation and Ed25519 signature verification. Stop on the first mismatch.
> 
> Sequential probe only. Batch signing remains disabled.  
> Upgrade execution disabled. Spending ceiling 0 lamports.
> 
> No transaction submission, buffer creation, SOL spending, program upgrade, Production change, or PR merge.
> 
> Authorization applies only to this commit and one diagnostic session.

---

## Configuration Requirements

This authorization enables ONLY:
- ✅ Sequential signing probe on exact commit ae366191
- ✅ Founder wallet sign up to 8 inert Devnet Memo transactions
- ✅ Sequential `signTransaction()` requests (one at a time)
- ✅ Local verification of message bytes and Ed25519 signatures
- ✅ Exact-byte preservation and signature verification

This authorization PROHIBITS:
- ❌ Batch signing (batch probe disabled)
- ❌ Upgrade execution (enabled:false, maxLamports:0)
- ❌ Transaction submission or broadcasting
- ❌ Buffer creation or program upgrades
- ❌ SOL spending (ceiling 0 lamports)
- ❌ Production changes
- ❌ PR merge

---

## Environment Variables for Vercel Preview

**To enable this authorization, set in Vercel Preview for commit ae366191:**

```
ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED=true
ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE=https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-<TO_BE_CREATED>
ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA=ae366191b159e2b11c130fd715aac8401380c959
```

**Ensure these remain disabled:**
```
ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED=false (or omitted)
ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED=false (or omitted)
ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_APPROVAL_REFERENCE=(omitted)
```

---

## Expected Behavior

**UI Display** (Vercel Preview at ae366191):
```
Execution: disabled · Ceiling: 0 lamports
Signing probes: batch=disabled, sequential=authorized
Proof approval: (none)
Probe approvals: sequential authorization (this comment URL)
```

**Sequential Signing Button**:
- ✅ **ENABLED** (founder wallet connected to Phantom, founder address verified)
- ✅ Requests up to 8 sequential signatures
- ✅ Verifies each message byte-for-byte against reviewed bytes
- ✅ Verifies Ed25519 signature validity
- ✅ Stops immediately on first mismatch

**Batch Signing Button**:
- ❌ **DISABLED** (batchProbeEnabled=false)
- Cannot be activated even though founder wallet is connected

---

## Approval Scope

- **Single session only**: One diagnostic test session
- **This commit only**: ae366191b159e2b11c130fd715aac8401380c959
- **No reuse**: Fresh approval required for any other commit
- **No automatic extension**: Expires after one session
- **No other transactions**: Only the 8 Devnet Memo probes authorized

---

## Verification Checklist

Before founder tests:
- [ ] Vercel Preview URL confirmed
- [ ] Deployment SHA verified as ae366191b159e2b11c130fd715aac8401380c959
- [ ] `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED=true` set
- [ ] `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE` set to this comment URL
- [ ] `ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA=ae366191b159e2b11c130fd715aac8401380c959` set
- [ ] Batch probe remains disabled
- [ ] Upgrade execution remains disabled (enabled:false, maxLamports:0)
- [ ] Authorization route returns correct gate status

---

## Notes

This authorization document serves as the reference for the sequential-only probe test. The founder's authorization statement above establishes the approval scope and constraints.

This approval is distinct from earlier batch-probe authorizations and follows the new independent authorization gate architecture where batch and sequential probes operate independently with separate approval references.

**No transaction submission, upgrades, or buffer creation will occur during this test.**
