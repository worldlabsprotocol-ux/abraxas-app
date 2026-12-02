# Vercel Preview Configuration for Sequential-Only Signing Diagnostic
## PR #1003 | Commit ae366191b159e2b11c130fd715aac8401380c959

**Status**: Configuration instructions provided. Manual Vercel setup required.

---

## Environment Variables Required

**Add to Vercel Preview environment** for deployment of commit `ae366191b159e2b11c130fd715aac8401380c959`:

### Sequential Probe Authorization (NEW)
```
ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED=true
ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE=https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-<COMMENT_ID>
```

### Commit Verification (REQUIRED for all gates)
```
ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA=ae366191b159e2b11c130fd715aac8401380c959
```

### Keep Disabled
```
ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED=false (or omit)
ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS=0 (or omit)
ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED=false (or omit)
ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_APPROVAL_REFERENCE=(omit)
```

---

## Configuration Steps

1. **Access Vercel Project**
   - Navigate to: https://vercel.com/worldlabsprotocol-uxs-projects/abraxas-app
   - Select: Settings → Environment Variables

2. **Filter for Preview Branch**
   - Branch: `codex/devnet-step5-phantom-signing`
   - Environment: Preview

3. **Add/Update Variables**
   - `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED` = `true`
   - `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE` = `https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-<COMMENT_ID>`
   - `ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA` = `ae366191b159e2b11c130fd715aac8501380c959`

4. **Verify Batch Probe is Disabled**
   - Delete or unset `ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED`
   - Delete or unset `ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_APPROVAL_REFERENCE`

5. **Trigger Redeploy**
   - Option A: Push new commit to branch (CI will auto-deploy)
   - Option B: Vercel Dashboard → Deployments → Redeploy latest commit
   - Wait for build to complete (typically 4-8 minutes)

6. **Verify Deployment**
   - Check deployment details match commit `ae366191b159e2b11c130fd715aac8401380c959`
   - Confirm Preview URL is accessible

---

## Verification After Deployment

Once Vercel redeploys, verify the authorization API:

**Expected API Response** at:
```
https://abraxas-app-git-codex-dev-232a67-worldlabsprotocol-uxs-projects.vercel.app/api/devnet-proof-upgrade/authorization
```

**Success Response**:
```json
{
  "enabled": false,
  "maxLamports": 0,
  "approvalReference": null,
  "batchProbeEnabled": false,
  "batchProbeApprovalReference": null,
  "sequentialProbeEnabled": true,
  "sequentialProbeApprovalReference": "https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-<COMMENT_ID>"
}
```

**Key Checks**:
✅ `enabled`: false (upgrade execution disabled)
✅ `maxLamports`: 0 (zero spending authorized)
✅ `batchProbeEnabled`: false (batch signing disabled)
✅ `sequentialProbeEnabled`: true (sequential signing ENABLED)
✅ `sequentialProbeApprovalReference`: contains the PR #1003 comment URL

---

## Expected UI Behavior After Configuration

**On the Devnet Proof Upgrade page**:

Display:
```
Execution: disabled · Ceiling: 0 lamports
Signing probes: batch=disabled, sequential=authorized
Proof approval: (none)
Probe approvals: sequential authorization (this comment URL)
```

Buttons:
- **Batch signing button**: ❌ DISABLED (grayed out)
- **Sequential signing button**: ✅ ENABLED (clickable when founder wallet connected)

---

## Troubleshooting

**If authorization API returns `sequentialProbeEnabled: false`**:
- Verify `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED=true` is set
- Verify `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE` matches PR #1003 comment format
- Verify `ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA=ae366191b159e2b11c130fd715aac8401380c959`
- Verify deployed commit is exactly ae366191
- Vercel URL path: Settings → Environment Variables → Check Preview branch

**If deployment SHA doesn't match**:
- Verify redeploy completed
- Check Vercel Deployments tab for latest build
- May need to manually redeploy (dashboard → Deployments → Redeploy)

**If Preview URL is inaccessible**:
- Vercel may require authentication
- Check Vercel project settings for visibility
- Confirm branch protection settings

---

## Post-Configuration Verification Script

After Vercel redeploy completes, run this verification:

```bash
# 1. Verify deployment SHA
curl -s https://abraxas-app-git-codex-dev-232a67-worldlabsprotocol-uxs-projects.vercel.app/api/public/deployment | jq .

# Expected output:
# {
#   "git_commit_sha": "ae366191b159e2b11c130fd715aac8401380c959",
#   "vercel_env": "preview"
# }

# 2. Verify authorization gates
curl -s https://abraxas-app-git-codex-dev-232a67-worldlabsprotocol-uxs-projects.vercel.app/api/devnet-proof-upgrade/authorization | jq .

# Expected output:
# {
#   "enabled": false,
#   "maxLamports": 0,
#   "approvalReference": null,
#   "batchProbeEnabled": false,
#   "batchProbeApprovalReference": null,
#   "sequentialProbeEnabled": true,
#   "sequentialProbeApprovalReference": "https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-..."
# }
```

---

## Why Manual Vercel Configuration is Required

This change requires:
1. Setting environment variables specific to Preview branch
2. Triggering a new Vercel deployment
3. Verifying the live deployment matches the commit SHA
4. Testing the live authorization API endpoint

These operations require:
- Vercel authentication/authorization
- Dashboard access or Vercel API credentials
- Deployment trigger permissions

These credentials are not available to automation in this context. The configuration must be done by:
- **Vercel project owner** (worldlabsprotocol-ux organization)
- **Vercel project admin/developer** with environment variable permissions
- **CI/CD system** with Vercel API token (if configured)

---

## Next Steps

1. **Operator**: Configure environment variables in Vercel dashboard
2. **Vercel**: Build and deploy commit ae366191
3. **Verification**: Test /api/devnet-proof-upgrade/authorization endpoint
4. **Report back**: Confirm deployment SHA and gate status
5. **Founder**: Can then proceed with sequential signing diagnostic test

---

## Configuration Summary

| Variable | Value | Branch | Purpose |
|----------|-------|--------|---------|
| `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED` | `true` | Preview | Enable sequential signing |
| `ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE` | PR #1003 comment URL | Preview | Reference founder approval |
| `ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA` | `ae366191b159e2b11c130fd715aac8401380c959` | Preview | Bind authorization to exact commit |
| `ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED` | (omit/false) | Preview | Keep batch disabled |
| `ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED` | (omit/false) | Preview | Keep upgrade disabled |
| `ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS` | (omit/0) | Preview | Keep spending at 0 |

**All other environment variables**: Leave as-is or delete/unset

**Branch scope**: `codex/devnet-step5-phantom-signing` (Preview only)

**Commit**: `ae366191b159e2b11c130fd715aac8401380c959` (exact)
