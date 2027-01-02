// FILE: app/api/launchpad/applications/route.ts
// List and provision Partner Launchpad sandbox applications.

import { NextRequest } from "next/server";
import {
  canProvisionLaunchpadApplication,
  enforceLaunchpadRateLimit,
  enforceLaunchpadTenantRateLimit,
  launchpadError,
  launchpadJson,
  requireLaunchpadSession,
} from "@/lib/partner/launchpad/apiHelpers";
import { provisionLaunchpadSandbox } from "@/lib/partner/launchpad/provisionSandbox";
import { mirrorInstitutionalAuthorityAfterProvision } from "@/lib/partner/trustExecution/bindSandboxInstitutionalAuthority";
import { buildTrustExecutionProvisionView } from "@/lib/partner/trustExecution/trustExecutionProvisionState";
import { resolveTrustExecutionAuthorityMode } from "@/lib/partner/trustExecution/trustExecutionAuthorityMode";
import { buildLaunchpadWorkspaceView } from "@/lib/partner/launchpad/workspaceView.server";
import { LAUNCHPAD_PUBLIC_ERRORS } from "@/lib/partner/launchpad/publicErrors";
import {
  attachPartnerConsoleSessionCookie,
  issuePartnerConsoleSessionToken,
} from "@/lib/partner/launchpad/partnerConsoleSession";
import { resolvePolicyChangeControlUiAvailability } from "@/lib/partner/launchpad/policyChangeControlAvailability";
import { withPolicyChangeControlUiFlag } from "@/lib/partner/launchpad/policyChangeControlUi";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireLaunchpadSession(req);
  if (!auth.ok) return auth.response;

  const [workspace, policyChangeControlAvailable] = await Promise.all([
    buildLaunchpadWorkspaceView(auth.session.partnerId),
    resolvePolicyChangeControlUiAvailability(),
  ]);
  if (!workspace) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.not_configured, 503);
  }

  const response = launchpadJson({
    ok: true,
    workspace: { ...withPolicyChangeControlUiFlag(workspace, policyChangeControlAvailable),
      can_create_application: canProvisionLaunchpadApplication(auth.session) },
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export async function POST(req: NextRequest) {
  const limited = await enforceLaunchpadRateLimit(req, "/api/launchpad/applications", 10);
  if (limited) return limited;

  const sessionAuth = await requireLaunchpadSession(req);
  if (!sessionAuth.ok) return sessionAuth.response;
  const session = sessionAuth.session;
  const sessionPartnerId = session.partnerId;
  const accountSession = session.authKind === "account" || Boolean(session.accountId);
  if (!canProvisionLaunchpadApplication(session)) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.forbidden, 403);
  }
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.forbidden, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.invalid_input, 400);
  }

  if (String(body.environment ?? "sandbox") === "production" || body.issue_production_key === true) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.forbidden, 403, "production_denied");
  }
  const forbiddenAuthority = [
    "policy_id",
    "policy_version",
    "issuer",
    "assurance",
    "signer",
    "network",
    "receipt_id",
    "organization_result",
  ];
  if (forbiddenAuthority.some((key) => key in body)) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.forbidden, 403);
  }

  const partnerId = String(body.partner_id ?? sessionPartnerId ?? "");
  if (!partnerId) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.invalid_input, 400, "partner_id required");
  }
  if (partnerId !== sessionPartnerId) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.forbidden, 403);
  }
  const tenantLimited = await enforceLaunchpadTenantRateLimit(
    req, "/api/launchpad/applications", sessionPartnerId, 5,
  );
  if (tenantLimited) return tenantLimited;

  const result = await provisionLaunchpadSandbox({
    applicationName: String(body.application_name ?? ""),
    displayName: String(body.display_name ?? body.application_name ?? ""),
    partnerId,
    publicSlug: body.public_slug ? String(body.public_slug) : undefined,
    policyTemplateId: String(body.policy_template_id ?? ""),
    customPolicy: body.custom_policy && typeof body.custom_policy === "object" ? {
      name: String((body.custom_policy as Record<string, unknown>).name ?? ""),
      userExplanation: String((body.custom_policy as Record<string, unknown>).user_explanation ?? ""),
      requiredClaimIds: Array.isArray((body.custom_policy as Record<string, unknown>).required_claim_ids)
        ? (body.custom_policy as Record<string, unknown>).required_claim_ids as string[]
        : [],
      minimumAssurance: String((body.custom_policy as Record<string, unknown>).minimum_assurance ?? "") as import("@/lib/credentials/claimSchema").AssuranceLevel,
      receiptLifetimeHours: Number((body.custom_policy as Record<string, unknown>).receipt_lifetime_hours ?? NaN),
    } : undefined,
    returnUrl: String(body.return_url ?? ""),
    idempotencyKey: body.idempotency_key ? String(body.idempotency_key) : undefined,
  });

  if (!result.ok) {
    const status = result.code === "conflict" ? 409 : 400;
    return launchpadError(
      LAUNCHPAD_PUBLIC_ERRORS[result.code === "provision_failed" ? "provision_failed" : "invalid_input"],
      status,
      result.code,
    );
  }

  const mirror = await mirrorInstitutionalAuthorityAfterProvision({
    applicationId: result.result.application_id,
    partnerId: result.result.partner_id,
    logContext: "launchpad/provision",
  });
  const trustExecution = buildTrustExecutionProvisionView({
    mode: resolveTrustExecutionAuthorityMode(),
    mirror,
  });

  const { api_key: _omitKey, ...safeApplication } = result.result;
  const res = launchpadJson({
    ok: true,
    idempotency_replay: result.idempotencyReplay,
    application: safeApplication,
    trust_execution: trustExecution,
    api_key: result.apiKey ?? null,
  });

  if (!accountSession && result.apiKey && result.result.api_key_id) {
    const token = await issuePartnerConsoleSessionToken({
      partnerId: result.result.partner_id,
      apiKeyId: result.result.api_key_id,
      environment: "sandbox",
    });
    if (token) {
      attachPartnerConsoleSessionCookie(res, token);
    }
  }

  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
