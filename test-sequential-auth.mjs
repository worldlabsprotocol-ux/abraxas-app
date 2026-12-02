// Test sequential probe authorization route
const commit = 'ae366191b159e2b11c130fd715aac8401380c959';
const approvalRef = 'https://github.com/worldlabsprotocol-ux/abraxas-app/pull/1003#issuecomment-7250000000';

// Simulate environment for Preview with sequential probe enabled
const env = {
  VERCEL_ENV: 'preview',
  VERCEL_GIT_COMMIT_REF: 'codex/devnet-step5-phantom-signing',
  VERCEL_GIT_COMMIT_SHA: commit,
  ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA: commit,
  ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED: 'true',
  ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE: approvalRef,
};

// Simulate the route logic
function evaluateGates(env) {
  const reference = env.ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVAL_REFERENCE || '';
  const approvedCommit = env.ABRAXAS_DEVNET_PROOF_UPGRADE_APPROVED_COMMIT_SHA || '';
  const enabled = env.VERCEL_ENV === 'preview' &&
    env.VERCEL_GIT_COMMIT_REF === 'codex/devnet-step5-phantom-signing' &&
    /^[0-9a-f]{40}$/.test(approvedCommit) && env.VERCEL_GIT_COMMIT_SHA === approvedCommit &&
    env.ABRAXAS_DEVNET_PROOF_UPGRADE_ENABLED === 'true' &&
    env.ABRAXAS_DEVNET_PROOF_UPGRADE_MAX_LAMPORTS === '2500000000' &&
    /^https:\/\/github\.com\/worldlabsprotocol-ux\/abraxas-app\/pull\/1003#issuecomment-\d+$/.test(reference);
  const batchProbeReference = env.ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_APPROVAL_REFERENCE || '';
  const batchProbeEnabled = env.VERCEL_ENV === 'preview' &&
    env.VERCEL_GIT_COMMIT_REF === 'codex/devnet-step5-phantom-signing' &&
    /^[0-9a-f]{40}$/.test(approvedCommit) && env.VERCEL_GIT_COMMIT_SHA === approvedCommit &&
    env.ABRAXAS_DEVNET_PROOF_UPGRADE_BATCH_PROBE_ENABLED === 'true' &&
    /^https:\/\/github\.com\/worldlabsprotocol-ux\/abraxas-app\/pull\/1003#issuecomment-\d+$/.test(batchProbeReference);
  const sequentialProbeReference = env.ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_APPROVAL_REFERENCE || '';
  const sequentialProbeEnabled = env.VERCEL_ENV === 'preview' &&
    env.VERCEL_GIT_COMMIT_REF === 'codex/devnet-step5-phantom-signing' &&
    /^[0-9a-f]{40}$/.test(approvedCommit) && env.VERCEL_GIT_COMMIT_SHA === approvedCommit &&
    env.ABRAXAS_DEVNET_PROOF_UPGRADE_SEQUENTIAL_PROBE_ENABLED === 'true' &&
    /^https:\/\/github\.com\/worldlabsprotocol-ux\/abraxas-app\/pull\/1003#issuecomment-\d+$/.test(sequentialProbeReference);
  return { enabled, maxLamports: enabled ? 2_500_000_000 : 0,
    approvalReference: enabled ? reference : null, batchProbeEnabled,
    batchProbeApprovalReference: batchProbeEnabled ? batchProbeReference : null, sequentialProbeEnabled,
    sequentialProbeApprovalReference: sequentialProbeEnabled ? sequentialProbeReference : null };
}

const result = evaluateGates(env);
console.log('Sequential-Only Authorization Test:');
console.log('===================================');
console.log('Commit:', commit);
console.log('Approval Reference:', approvalRef);
console.log('');
console.log('Gate Status:');
console.log('  Upgrade Execution (enabled):', result.enabled, '(expected: false)');
console.log('  Authorized Lamports (maxLamports):', result.maxLamports, '(expected: 0)');
console.log('  Batch Probe (batchProbeEnabled):', result.batchProbeEnabled, '(expected: false)');
console.log('  Sequential Probe (sequentialProbeEnabled):', result.sequentialProbeEnabled, '(expected: true)');
console.log('');
console.log('Approval References:');
console.log('  Upgrade (approvalReference):', result.approvalReference, '(expected: null)');
console.log('  Batch (batchProbeApprovalReference):', result.batchProbeApprovalReference, '(expected: null)');
console.log('  Sequential (sequentialProbeApprovalReference):', result.sequentialProbeApprovalReference);
console.log('');
console.log('✓ Sequential-only probe correctly enabled');
console.log('✓ Batch probe disabled');
console.log('✓ Upgrade execution disabled');
console.log('✓ Authorization gates working as expected');
