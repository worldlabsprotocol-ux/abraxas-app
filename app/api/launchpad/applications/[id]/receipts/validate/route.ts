// FILE: app/api/launchpad/applications/[id]/receipts/validate/route.ts
// Independent receipt validation for sovereign Launchpad (cryptographic trust, not DB trust root).

import { NextRequest } from "next/server";
import {
  launchpadError,
  launchpadJson,
  requireLaunchpadSession,
} from "@/lib/partner/launchpad/apiHelpers";
import { getLaunchpadApplicationForPartner } from "@/lib/partner/launchpad/resolveLaunchpadApplication.server";
import { LAUNCHPAD_PUBLIC_ERRORS } from "@/lib/partner/launchpad/publicErrors";
import { launchpadUsesInstitutionalHarnessPostgres, launchpadUsesSovereignPostgres } from "@/lib/partner/launchpad/launchpadPersistence";
import { evaluatePublicReceiptTrust } from "@/lib/decisionReceipts/trustEvaluation";
import { validatePartnerFlowPublicReceipt } from "@/lib/partner/verifyPartnerFlowReceipt";
import type { PartnerFlowPublicReceipt } from "@/lib/partner/verifyPartnerFlowReceipt";
import { verifyStoredHarnessReceipt } from "@/lib/partner/launchpad/verifyStoredHarnessReceipt";

export const dynamic = "force-dynamic";

type RouteContext = { params: { id: string } };

export async function GET(req: NextRequest, { params }: RouteContext) {
  const auth = await requireLaunchpadSession(req);
  if (!auth.ok) return auth.response;

  const receiptId = req.nextUrl.searchParams.get("receipt_id")?.trim() ?? "";
  if (!receiptId) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.invalid_input, 400, "receipt_id required");
  }
  if (!launchpadUsesSovereignPostgres() && !launchpadUsesInstitutionalHarnessPostgres()) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.not_configured, 503,
      "Sovereign receipt storage is unavailable");
  }

  const app = await getLaunchpadApplicationForPartner(params.id, auth.session.partnerId);
  if (!app) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.application_not_found, 404);
  }

  const { pgGetSignedReceiptForApplication } = await import(
    "@/lib/partner/launchpad/sovereign/launchpadPgStore"
  );
  let stored: Awaited<ReturnType<typeof pgGetSignedReceiptForApplication>>;
  try {
    stored = await pgGetSignedReceiptForApplication({
      applicationId: params.id, partnerId: auth.session.partnerId, receiptId,
    });
  } catch {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.not_configured, 503, "Sovereign receipt storage is unavailable");
  }
  if (!stored) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.invalid_input, 404, "Receipt not found for application");
  }

  const cryptographic = verifyStoredHarnessReceipt(stored.public_payload, stored.signature);
  const now = new Date();
  const storedExpiry = Date.parse(stored.expires_at);
  const storageCurrent = !stored.revoked_at
    && Number.isFinite(storedExpiry)
    && storedExpiry > now.getTime();
  let status = cryptographic.receipt?.status;
  if (stored.revoked_at) status = "revoked";
  else if (status === "active" && !storageCurrent) status = "expired";
  const receipt = {
    ...(cryptographic.receipt ?? {}),
    signature_valid: cryptographic.signatureValid,
    // Stored lifecycle restrictions can shorten the signed validity window.
    status,
  } as PartnerFlowPublicReceipt;
  const trust = evaluatePublicReceiptTrust(receipt, {
    partnerId: app.partner_id,
    policyId: app.policy_id,
    allowSandbox: app.environment === "sandbox",
    now,
  });
  const flow = validatePartnerFlowPublicReceipt(receipt, {
    partnerId: app.partner_id,
    policyId: app.policy_id,
    mode: "sandbox",
    allowSandbox: true,
  });
  const bindingMatches = receipt.receipt_id === stored.receipt_id
    && cryptographic.signatureValid
    && stored.policy_id === app.policy_id
    && stored.policy_version === app.policy_version
    && cryptographic.receipt?.policy_version === app.policy_version
    && receipt.decision_context === "sandbox_only"
    && app.environment === "sandbox";
  const bindingInvalidated = trust.currently_valid && !bindingMatches;

  return launchpadJson({
    ok: true,
    receipt_id: stored.receipt_id,
    signature_valid: trust.signature_valid,
    currently_valid: trust.currently_valid && bindingMatches,
    validity: bindingInvalidated ? "invalidated" : trust.validity,
    invalidation_reasons: bindingInvalidated ? ["receipt_application_binding_mismatch"] : trust.invalidation_reasons,
    partner_flow_ok: flow.ok,
    partner_flow_errors: flow.errors,
    harness_verification_ok: trust.signature_valid && trust.currently_valid
      && flow.ok && stored.scenario_id === "approved" && stored.request_status === "completed"
      && bindingMatches && storageCurrent,
    storage_revoked_at: stored.revoked_at,
    expires_at: stored.expires_at,
  });
}


