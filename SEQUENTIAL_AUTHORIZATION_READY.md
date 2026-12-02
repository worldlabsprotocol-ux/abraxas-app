# Sequential-Only Phantom Signing Authorization
## Ready for Founder Test Session

**Commit**: `ae366191b159e2b11c130fd715aac8401380c959`  
**Branch**: `codex/devnet-step5-phantom-signing`  
**Authorization Date**: 2026-12-01 22:50 UTC  
**Type**: ONE sequential signing-only diagnostic

---

## Founder Authorization Summary

✅ **Authorized**: Up to eight inert Devnet Memo signatures via sequential `signTransaction()` requests  
✅ **Probe Type**: Sequential only (batch signing disabled)  
✅ **ComputeBudget**: Pre-authorized 200,000 CU, zero priority fee  
✅ **Verification**: Exact message-byte preservation and Ed25519 signature verification  
✅ **Stop Condition**: Stop on first mismatch  

✅ **Execution**: Disabled (enabled:false, maxLamports:0)  
✅ **Spending**: 0 lamports  
✅ **Submission**: None (read-only signatures only)  
✅ **Buffer Creation**: Disabled  
✅ **Program Upgrade**: Disabled  
✅ **Production Change**: None  
✅ **PR Merge**: Not authorized  

---

## Deployment Information

**Preview URL**: https://abraxas-app-git-codex-dev-232a67-worldlabsprotocol-uxs-projects.vercel.app

**Deployment ID**: HJibCDtUUAnifzwUHTxKSDoBvLZi

**Deployment Status**: ✅ Ready (2026-12-01 23:15:05 UTC)

**Exact Commit Verification**: ✅ ae366191b159e2b11c130fd715aac8401380c959

---

## Authorization Gate Configuration

**When configured with the environment variables below, the Preview will enable sequential-only signing:**

```
ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED=true
ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE=https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-<COMMENT_ID>
ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA=ae366191b159e2b11c130fd715aac8401380c959
```

**Remaining disabled:**
```
ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED=false (or omitted)
ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED=false (or omitted)
```

---

## Expected UI Behavior

**Authorization Status Display**:
```
Execution: disabled · Ceiling: 0 lamports
Signing probes: batch=disabled, sequential=authorized
Proof approval: (none)
Probe approvals: sequential authorization (this comment URL)
```

**Batch Signing Button** ❌ DISABLED
- Automatically disabled
- Cannot be activated
- Batch probe gate is off

**Sequential Signing Button** ✅ ENABLED (when founder wallet connected)
- Text: "Test 8 sequential Phantom signTransaction memo probe — no submission"
- Sends ONE signature request at a time to Phantom
- Verifies each returned message matches reviewed bytes
- Verifies Ed25519 signature is valid
- Stops immediately on any mismatch
- Discard signed transactions (never submitted)

---

## Proof of Authorization

The founder's authorization statement establishes:

1. **Scope**: ONE diagnostic session only
2. **Signing Method**: Sequential `signTransaction()` only (not `signAllTransactions()`)
3. **Transaction Count**: Up to 8 inert Devnet Memo transactions
4. **Verification**: Exact message-byte preservation + Ed25519 signature checks
5. **Execution**: Disabled (no submission, spending, or upgrades)
6. **Commit Binding**: This exact commit ae366191 only
7. **Session Limit**: One test session only

---

## Pre-Test Verification Checklist

Before founder tests, verify:

✅ Vercel Preview URL is accessible: https://abraxas-app-git-codex-dev-232a67-worldlabsprotocol-uxs-projects.vercel.app

✅ Deployment SHA is exactly ae366191b159e2b11c130fd715aac8401380c959

✅ Environment variables configured:
  - ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED=true
  - ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE set to PR #1003 comment URL
  - ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA=ae366191b159e2b11c130fd715aac8401380c959

✅ Batch probe remains disabled:
  - ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED not set or false

✅ Upgrade execution remains disabled:
  - ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED not set or false
  - ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS not set

✅ Authorization route returns:
  - enabled: false
  - maxLamports: 0
  - batchProbeEnabled: false
  - sequentialProbeEnabled: true
  - sequentialProbeApprovalReference: (this comment URL)

✅ Sequential signing button is enabled on the page

✅ Batch signing button is disabled on the page

---

## Test Procedure (Founder Only)

1. **Connect Phantom** to the founder wallet
   - Verify wallet address shows as founder

2. **Click "Test 8 sequential Phantom signTransaction memo probe — no submission"**
   - Phantom will appear with signature request #1

3. **For each of 8 Phantom requests**:
   - Review the message in Phantom
   - Verify message matches expected Memo text
   - **Approve the signature** (or reject to stop)
   - Application will verify returned signature locally
   - If verified, application requests next signature

4. **If any signature fails verification**:
   - Application stops immediately
   - Displays detailed mismatch information (without logging signed bytes)
   - No further requests sent to Phantom

5. **After all 8 signatures**:
   - Application displays completion message
   - Signed transactions exist only in memory
   - Browser closes transaction data
   - No broadcast or submission occurs

---

## Expected Outcomes

**Success Case**:
- 8 sequential signature requests
- Each signature verifies locally
- Message bytes match exactly
- Ed25519 signatures valid
- No transactions submitted
- No SOL spent
- Status: "Phantom signed 8 Devnet memo transactions one at a time; each message matched the reviewed bytes and signatures verified locally. No transaction was submitted or stored."

**Mismatch Case** (stops immediately):
- Signature request N fails verification
- Application displays: "Sequential-sign probe stopped: [specific mismatch details]"
- Remaining signatures not requested
- No impact to Phantom wallet or Devnet

**User Rejection** (stops immediately):
- Founder rejects signature in Phantom
- Application displays: "Phantom declined the sequential probe. No transaction was submitted."

---

## Security Boundaries Maintained

✅ **Eight Unsigned Transactions**: WRITE_BATCH=8 inert Devnet Memo probes

✅ **No RPC Credentials**: Devnet public endpoint only (https://api.devnet.solana.com)

✅ **No Submission**: Signatures exist only in memory during proof

✅ **No Buffer Creation**: Upgrade loader buffer not touched

✅ **No Program Upgrade**: Proof Continuity code unchanged

✅ **No SOL Spent**: Founder wallet not debited

✅ **No Production Impact**: Devnet only, Preview environment only

✅ **Exact Byte Verification**: All message bytes verified against reviewed baseline

✅ **Ed25519 Verification**: All signatures verified cryptographically

---

## Session Scope

This authorization is limited to:
- **One diagnostic session** (single test run)
- **This exact commit** ae366191b159e2b11c130fd715aac8401380c959
- **Sequential probe only** (batch remains disabled)
- **Preview environment only**
- **Signing only** (no execution)

After this session, a new authorization is required for any additional testing.

---

## Notes

- Batch signing remains disabled by design (independent gate)
- Upgrade execution remains disabled (enabled:false)
- Both signing probes (batch and sequential) are now independently authorized
- Each probe requires its own fresh approval reference on PR #1003
- This architecture prevents accidental batch activation under sequential-only authorization
- Full security boundaries preserved; existing signing verification logic unchanged
