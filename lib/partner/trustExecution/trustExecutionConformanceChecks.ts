// FILE: lib/partner/trustExecution/trustExecutionConformanceChecks.ts
// Offline Partner Flow conformance probes for trust-execution integrator contract.

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { Keypair } from "@solana/web3.js";
import {
  buildWalletScopedTrustExecutionMessage,
  normalizeAgentPrincipal,
  parseWalletScopedTrustExecutionBinding,
  scopedTrustBindingMatchesChallengeRow,
} from "@/lib/auth/walletAuthorization/scopedExecutionEnvelope";
import {
  PARTNER_FLOW_OPENAPI_SPEC_RELATIVE_PATH,
  PARTNER_FLOW_TRUST_EXECUTION_OPERATION_IDS,
  PARTNER_FLOW_TRUST_EXECUTION_VERIFICATION_MATERIAL_FIELDS,
} from "@/lib/partner/partnerFlowOpenApiContract";
import { verifyPassportSolanaPersonalMessage } from "@/lib/auth/passportSolanaAuth/verifySignature";
import { signWalletScopedTrustMessage } from "@/lib/protocolExecution/walletSovereignTrustPath";
import type { ConformanceCheck } from "@/lib/partner/partnerConformanceHarness";

function check(
  id: string,
  label: string,
  status: "pass" | "fail",
  evidence: string,
): ConformanceCheck {
  return { id, label, status, evidence };
}

function readOpenApiSpec(): string {
  const path = join(process.cwd(), PARTNER_FLOW_OPENAPI_SPEC_RELATIVE_PATH);
  return readFileSync(path, "utf8");
}

export function trustExecutionConformanceChecks(): ConformanceCheck[] {
  const checks: ConformanceCheck[] = [];
  const specPath = join(process.cwd(), PARTNER_FLOW_OPENAPI_SPEC_RELATIVE_PATH);
  if (!existsSync(specPath)) {
    checks.push(
      check(
        "conformance-trust-execution-openapi-present",
        "Trust-execution routes documented in Partner Flow OpenAPI",
        "fail",
        `Missing ${PARTNER_FLOW_OPENAPI_SPEC_RELATIVE_PATH}`,
      ),
    );
    return checks;
  }

  const spec = readOpenApiSpec();
  const missingOps = PARTNER_FLOW_TRUST_EXECUTION_OPERATION_IDS.filter(
    (operationId) => !new RegExp(`operationId:\\s*${operationId}\\b`).test(spec),
  );
  checks.push(
    check(
      "conformance-trust-execution-openapi-present",
      "Trust-execution routes documented in Partner Flow OpenAPI",
      missingOps.length === 0 ? "pass" : "fail",
      missingOps.length === 0
        ? `operationIds: ${PARTNER_FLOW_TRUST_EXECUTION_OPERATION_IDS.join(", ")}`
        : `missing operationId entries: ${missingOps.join(", ")}`,
    ),
  );

  const missingMaterialFields = PARTNER_FLOW_TRUST_EXECUTION_VERIFICATION_MATERIAL_FIELDS.filter(
    (field) => !spec.includes(`${field}:`),
  );
  checks.push(
    check(
      "conformance-trust-execution-verification-material-schema",
      "OpenAPI defines independent_verification_material fields",
      missingMaterialFields.length === 0 ? "pass" : "fail",
      missingMaterialFields.length === 0
        ? PARTNER_FLOW_TRUST_EXECUTION_VERIFICATION_MATERIAL_FIELDS.join(", ")
        : `missing in spec: ${missingMaterialFields.join(", ")}`,
    ),
  );

  const binding = {
    domain: "conformance.abraxas.test",
    audience: "abraxas_wallet_trust_execution",
    walletAddress: Keypair.generate().publicKey.toBase58(),
    uri: "https://conformance.abraxas.test/trust",
    solanaNetwork: "devnet",
    nonce: "conf-nonce",
    issuedAt: "2026-06-01T00:00:00.000Z",
    expiresAt: "2099-06-01T00:00:00.000Z",
    requestId: "wstc_conformance_delegated",
    origin: "https://conformance.abraxas.test",
    partnerId: "partner-conformance",
    applicationId: "00000000-0000-4000-8000-00000000c0ff",
    action: "partner_flow:evaluate",
    resource: "abraxas:partner-flow:trust-execution:conf",
    policyId: "policy-conformance",
    agentPrincipal: "agent:bot@conformance.example",
  };
  const message = buildWalletScopedTrustExecutionMessage(binding);
  const parsed = parseWalletScopedTrustExecutionBinding(message);
  const delegatedOk =
    parsed?.agentPrincipal === binding.agentPrincipal
    && scopedTrustBindingMatchesChallengeRow(parsed, {
      partnerId: binding.partnerId,
      applicationId: binding.applicationId,
      action: binding.action,
      policyId: binding.policyId,
      walletAddress: binding.walletAddress,
      nonce: binding.nonce,
    });
  checks.push(
    check(
      "conformance-trust-execution-delegated-envelope",
      "Delegated agent_principal round-trips in scoped wallet envelope",
      delegatedOk ? "pass" : "fail",
      delegatedOk
        ? `agent_principal=${binding.agentPrincipal}`
        : "parse or binding match failed",
    ),
  );

  const badPrincipal = normalizeAgentPrincipal("agent with spaces");
  checks.push(
    check(
      "conformance-trust-execution-invalid-agent-principal",
      "Invalid agent_principal tokens fail closed at normalization",
      badPrincipal === null ? "pass" : "fail",
      badPrincipal === null ? "rejected whitespace principal" : "unexpected accept",
    ),
  );

  const kp = Keypair.generate();
  const holderBinding = { ...binding, walletAddress: kp.publicKey.toBase58() };
  const storedMessage = buildWalletScopedTrustExecutionMessage(holderBinding);
  const swappedBinding = { ...holderBinding, agentPrincipal: "agent:evil" };
  const swappedMessage = buildWalletScopedTrustExecutionMessage(swappedBinding);
  const signature = signWalletScopedTrustMessage(swappedMessage, kp);
  const wrongMessageValid = verifyPassportSolanaPersonalMessage({
    message: storedMessage,
    signature,
    walletAddress: kp.publicKey.toBase58(),
  });
  checks.push(
    check(
      "conformance-trust-execution-principal-swap-signature",
      "Signature on swapped agent_principal does not verify against original challenge message",
      wrongMessageValid === false ? "pass" : "fail",
    wrongMessageValid === false
      ? "distinct messages → invalid_signature at authorize"
      : "signature unexpectedly verified across principal swap",
    ),
  );

  return checks;
}