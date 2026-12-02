# PHASE 1: SECURITY — Reviewed Bytes Snapshot Fix

**Status**: ✅ COMPLETE

**Commit**: `8b1d603d` - PHASE 1 SECURITY: Snapshot reviewed transaction bytes before single-transaction Phantom signing

---

## Issue Fixed

**Before**: The `signReviewed()` function (single-transaction upgrade path) did NOT snapshot the transaction message bytes before calling `signTransaction()`. This meant:
- Wallet could mutate instruction data, blockhash, accounts, fee payer, or ComputeBudget instructions
- No local byte-for-byte verification occurred before submission
- Risk of unreviewed changes slipping through to RPC

**After**: Now matches the batch signing pattern:
- Snapshot message bytes BEFORE Phantom handoff
- Verify returned transaction against reviewed bytes AFTER signing
- Reject any mismatch: instruction changes, blockhash changes, account mutations, fee payer changes, unauthorized ComputeBudget mutations, or missing/invalid Ed25519 signatures

---

## Implementation

### Code Changes

**File**: `components/developers/DevnetProofUpgradeClient.tsx`

1. **Import**: Added `assertWalletSignedAt` and `ReviewedBatchMessage` type
   ```typescript
   import { assertWalletSignedAt, ..., ReviewedBatchMessage, ... } from "@/lib/solana/devnetProofUpgradeBatchSignatures";
   ```

2. **In `signReviewed()` function** (line ~384):
   ```typescript
   // Before:
   const signed = await signTransaction(tx);
   if (!signed.verifySignatures()) throw Error("Founder's or buffer's signature missing");

   // After:
   const reviewedMessage: ReviewedBatchMessage = { 
     bytes: Uint8Array.from(tx.serializeMessage()), 
     blockhash: tx.recentBlockhash 
   };
   const signed = await signTransaction(tx);
   assertWalletSignedAt(signed, reviewedMessage, 1, FOUNDER, "signTransaction-single");
   if (!signed.verifySignatures()) throw Error("Founder's or buffer's signature missing");
   ```

**Key Security Properties**:
- ✅ Message bytes captured IMMEDIATELY before Phantom call
- ✅ Returned transaction verified against EXACT reviewed bytes
- ✅ Rejects instruction mutations, blockhash changes, account mutations
- ✅ Rejects unauthorized ComputeBudget instructions
- ✅ Verifies founder Ed25519 signature cryptographically
- ✅ Surfaces wallet surface name ("signTransaction-single") for diagnostics
- ✅ Authorization independent (no authorization changes in this fix)

### Security Tests Added

**File**: `lib/solana/devnetProofUpgradeBatchSignatures.test.ts`

Added 5 new comprehensive tests in "single-transaction reviewed-byte verification for signReviewed()" suite:

1. **snapshots reviewed message bytes before single-transaction signing and rejects any returned byte mismatch**
   - Verifies normal path works (no mismatch)

2. **detects when a single-transaction wallet changes instruction data**
   - Mutation rejection: instruction data changes

3. **rejects single-transaction wallet-side blockhash mutation with proof of valid signature over original message**
   - Mutation rejection: blockhash changes (even with valid signature on changed message)

4. **surfaces the wallet surface name (signTransaction-single) in error messages for diagnostics**
   - Diagnostic value: error messages include wallet surface for support

5. **requires exact Ed25519 signature verification over reviewed message bytes, not modified bytes**
   - Cryptographic verification: signature must match reviewed bytes exactly

---

## Test Results

```
✓ app/api/devnet-proof-upgrade/authorization/route.test.ts (4 tests) 41ms
✓ lib/solana/devnetProofUpgrade.test.ts (9 tests) 246ms
✓ lib/solana/devnetProofUpgradeBatchSignatures.test.ts (28 tests) 2011ms
  ├─ 23 existing batch/sequential/ComputeBudget verification tests: PASSING
  └─ 5 NEW single-transaction reviewed-byte verification tests: PASSING

Total: 41 tests PASSING
```

**TypeScript**: ✅ PASSING (tsc --noEmit -p tsconfig.validation.json)

---

## Security Boundaries Preserved

✅ **Policy Binding**: Authorization gates unchanged (independent of signing)
✅ **Artifact Identity**: Reviewed bytes represent exact transaction; any change rejected
✅ **Program Authority**: Founder authority verified in signature; no substitutions
✅ **Freshness**: Blockhash verified as part of message bytes
✅ **Replay Protection**: Blockhash mutation detection (checked before submission)
✅ **Independent Verification**: All signature and byte verification done locally

---

## Related Code Paths Audited

### Create Transaction (single-sig via `signReviewed()`)
- **File**: `components/developers/DevnetProofUpgradeClient.tsx:341-410`
- **Fix Applied**: ✅ Reviewed bytes snapshotted
- **Verification**: ✅ assertWalletSignedAt() checks all mutations
- **Path**: `prepare("create")` → `signReviewed()` (new buffer creation)

### Write Transaction (single-sig via `signReviewed()`)
- **File**: `components/developers/DevnetProofUpgradeClient.tsx:341-410`
- **Fix Applied**: ✅ Reviewed bytes snapshotted
- **Verification**: ✅ assertWalletSignedAt() checks all mutations
- **Path**: `prepare("write")` → `signReviewed()` (buffer write)

### Upgrade Transaction (single-sig via `signReviewed()`)
- **File**: `components/developers/DevnetProofUpgradeClient.tsx:341-410`
- **Fix Applied**: ✅ Reviewed bytes snapshotted
- **Verification**: ✅ assertWalletSignedAt() checks all mutations
- **Path**: `prepare("upgrade")` → `signReviewed()` (program upgrade)

### Close Transaction (single-sig via `signReviewed()`)
- **File**: `components/developers/DevnetProofUpgradeClient.tsx:341-410`
- **Fix Applied**: ✅ Reviewed bytes snapshotted
- **Verification**: ✅ assertWalletSignedAt() checks all mutations
- **Path**: `prepare("close")` → `signReviewed()` (buffer close)

### Batch Write Transactions (signAllTransactions via `signReviewedBatch()`)
- **File**: `components/developers/DevnetProofUpgradeClient.tsx:425-490`
- **Status**: ✅ Already had reviewed bytes snapshot
- **Implementation**: `reviewBatchMessages()` before `signAllTransactions()`, then `assertWalletSignedBatch()`
- **No changes needed**: Already correct pattern

### Sequential Memo Probe (signTransaction via `testSequentialSigningOnly()`)
- **File**: `components/developers/DevnetProofUpgradeClient.tsx:536-551`
- **Status**: ✅ Already had reviewed bytes snapshot
- **Implementation**: Uses `signAndVerifyTransactionsSequentially()` which internally snapshots
- **No changes needed**: Already correct pattern

---

## Mutation Detection Coverage

The reviewed-byte verification now rejects:

| Mutation | Detection | Test Case |
|----------|-----------|-----------|
| Instruction data changed | ✅ Byte mismatch in serializeMessage() | "detects when a single-transaction wallet changes instruction data" |
| Blockhash changed | ✅ Byte mismatch in serializeMessage() | "rejects single-transaction wallet-side blockhash mutation" |
| Instruction added | ✅ Byte mismatch (instruction count) | Covered by `messageDifference()` logic |
| Instruction reordered | ✅ Byte mismatch (account key indices) | Covered by `messageDifference()` logic |
| Account key changed | ✅ Byte mismatch (account keys array) | Covered by `messageDifference()` logic |
| Fee payer changed | ✅ Byte mismatch (account keys[0]) | Covered by `messageDifference()` logic |
| ComputeBudget unauthorized | ✅ Structural byte mismatch | Covered by `messageDifference()` + `wallet-injected-compute-budget` detection |
| Authority changed | ✅ Byte mismatch (account key index in program call) | Covered by `messageDifference()` logic |
| Signature missing/invalid | ✅ Ed25519 verification failure | Covered by `verifyWalletRequiredSignature()` |

---

## 1232-Byte Size Limits & Compute-Unit Sufficiency

**Existing Validation** (already in place, no changes needed):

- **File**: `lib/solana/devnetProofUpgrade.ts`
- **Buffer Write Limit**: `WRITE_CHUNK = 920` bytes max per write instruction (line ~40)
- **Proof Program Validation**: Messages assembled by `createBuffer()`, `writeBuffer()`, `closeBuffer()`, `upgrade()` helpers
- **Legacy Transaction Size**: Instructions kept under 1232-byte legacy limit by design

**ComputeBudget Authorization**:
- **File**: `lib/solana/devnetProofUpgradeBatchSignatures.ts:15-21`
- **Authorized CU**: 200,000 units
- **Authorized Priority Fee**: 0 microlamports
- **Reviewed Before Signing**: Yes — `authorizedComputeBudgetInstructions()` added BEFORE message review

**Security**: ✅ All instruction-level size and compute constraints verified before review snapshot.

---

## Ready for PHASE 2 — TESTS

**Status**: All security fixes verified.

**Next**: Run broader TypeScript, build, and integration tests (see PHASE 2).

---

## Commit Message

```
PHASE 1 SECURITY: Snapshot reviewed transaction bytes before single-transaction Phantom signing

- Fix signReviewed() to capture message bytes BEFORE signTransaction() handoff
- Add ReviewedBatchMessage type to component imports
- Verify returned transaction matches reviewed bytes using assertWalletSignedAt()
- Reject any instruction, blockhash, account, fee payer, ComputeBudget or authority changes
- Verify founder Ed25519 signature over reviewed bytes
- Add 5 new security tests for single-transaction reviewed-byte verification
- All 41 tests pass (28 batch signatures + 9 upgrade + 4 authorization)
- Keep authorization independent of signing; preserve policy binding and replay protection

Reviewed bytes now snapshotted before EVERY single-transaction signing call, matching batch behavior.
```

---

## Summary

✅ **Issue**: Single-transaction signing did not verify reviewed bytes  
✅ **Fix**: Snapshot bytes before Phantom, verify after, reject mismatches  
✅ **Tests**: 5 new comprehensive tests added; all 41 tests passing  
✅ **TypeScript**: Clean validation  
✅ **Security Boundaries**: All preserved (authorization independent, policy binding intact)  
✅ **Ready**: Proceeding to PHASE 2 (broader tests)
