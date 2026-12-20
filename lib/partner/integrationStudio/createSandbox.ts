// FILE: lib/partner/integrationStudio/createSandbox.ts
// Browser-first sandbox create. New visitors receive an isolated tenant; existing sessions reuse their tenant.

import { NextRequest } from "next/server";
import {
  enforceLaunchpadRateLimit,
  enforceLaunchpadTenantRateLimit,
  launchpadError,
  launchpadJson,
  requireLaunchpadSession,
} from "@/lib/partner/launchpad/apiHelpers";
import { provisionLaunchpadSandbox } from "@/lib/partner/launchpad/provisionSandbox";
import { recordLaunchpadActivity } from "@/lib/partner/launchpad/recordActivity";
import { buildLaunchpadIntegrationDocs } from "@/lib/partner/launchpad/integrationDocs";
import { LAUNCHPAD_PUBLIC_ERRORS } from "@/lib/partner/launchpad/publicErrors";
import { requireSupabaseAdmin } from "@/lib/supabase/admin";
import {
  attachPartnerConsoleSessionCookie,
  issuePartnerConsoleSessionToken,
} from "@/lib/partner/launchpad/partnerConsoleSession";
import { studioSnippetForApplication } from "@/lib/partner/integrationStudio/snippets";
import { launchpadResumeHref, partnerActivationPublicView } from "@/lib/partner/activationPath";
import type { LaunchpadApplicationRow } from "@/lib/partner/launchpad/types";
import {
  assertAuthoritativeProvisionBinding,
  clientPolicyIdOverrideRejected,
  resolveStudioPolicyTemplateId,
} from "@/lib/partner/integrationStudio/provisionPolicyAuthority";
import { mirrorInstitutionalAuthorityAfterProvision } from "@/lib/partner/trustExecution/bindSandboxInstitutionalAuthority";
import { buildTrustExecutionProvisionView } from "@/lib/partner/trustExecution/trustExecutionProvisionState";
import { resolveTrustExecutionAuthorityMode } from "@/lib/partner/trustExecution/trustExecutionAuthorityMode";

export const STUDIO_CREATE_ROUTE = "/api/developers/integration-studio" as const;

export type StudioCreateErrorCode =
  | "unauthorized"
  | "forbidden"
  | "invalid_input"
  | "return_url_rejected"
  | "policy_template_invalid"
  | "production_denied"
  | "rate_limited"
  | "provision_failed"
  | "not_configured";

function studioError(code: StudioCreateErrorCode, status: number) {
  const mapped =
    code === "unauthorized" ? LAUNCHPAD_PUBLIC_ERRORS.unauthorized
    : code === "forbidden" ? LAUNCHPAD_PUBLIC_ERRORS.forbidden
    : code === "return_url_rejected" ? LAUNCHPAD_PUBLIC_ERRORS.return_url_rejected
    : code === "policy_template_invalid" ? LAUNCHPAD_PUBLIC_ERRORS.policy_template_invalid
    : code === "rate_limited" ? LAUNCHPAD_PUBLIC_ERRORS.sandbox_rate_limited
    : code === "not_configured" ? LAUNCHPAD_PUBLIC_ERRORS.not_configured
    : code === "provision_failed" ? LAUNCHPAD_PUBLIC_ERRORS.provision_failed
    : LAUNCHPAD_PUBLIC_ERRORS.invalid_input;
  return launchpadError(mapped, status, code);
}

function safeApplicationView(input: {
  application_id: string;
  partner_id: string;
  public_slug: string;
  policy_id: string;
  policy_version: number;
  key_prefix: string;
  hosted_verify_url: string;
  policy_template_id: string;
}) {
  return {
    application_id: input.application_id,
    partner_id: input.partner_id,
    public_slug: input.public_slug,
    policy_id: input.policy_id,
    policy_version: input.policy_version,
    key_prefix: input.key_prefix,
    hosted_verify_url: input.hosted_verify_url,
    policy_template_id: input.policy_template_id,
    environment: "sandbox" as const,
  };
}

export async function createStudioSandbox(req: NextRequest) {
  const ipLimited = await enforceLaunchpadRateLimit(req, STUDIO_CREATE_ROUTE, 8);
  if (ipLimited) return ipLimited;

  const auth = await requireLaunchpadSession(req);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return studioError("invalid_input", 400);
  }

  if (String(body.environment ?? "sandbox") === "production") {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.forbidden, 403, "production_denied");
  }
  if (auth.ok && auth.session.environment === "production" && body.issue_production_key === true) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.forbidden, 403, "production_denied");
  }

  const applicationName = String(body.application_name ?? "").trim();
  const returnUrl = String(body.return_url ?? "").trim();
  if (!applicationName || !returnUrl) {
    return studioError("invalid_input", 400);
  }

  // The browser nonce makes retries stable without becoming an authentication credential.
  const anonymousSandboxId = String(body.sandbox_id ?? "").trim();
  const anonymousSuffix = anonymousSandboxId.replace(/[^a-f0-9]/gi, "").toLowerCase().slice(0, 12);
  const anonymousName = applicationName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  if (!auth.ok && (anonymousSuffix.length < 12 || !anonymousName)) {
    return studioError("invalid_input", 400);
  }

  const partnerId = auth.ok
    ? auth.session.partnerId
    : `studio-${anonymousName}-${anonymousSuffix}`;

  if (body.partner_id && String(body.partner_id) !== partnerId) {
    return studioError("forbidden", 403);
  }

  const tenantLimited = await enforceLaunchpadTenantRateLimit(
    req,
    STUDIO_CREATE_ROUTE,
    partnerId,
    5,
  );
  if (tenantLimited) return tenantLimited;

  const policyTemplateId = resolveStudioPolicyTemplateId(body);
  if (!policyTemplateId) {
    return studioError("policy_template_invalid", 400);
  }

  if (clientPolicyIdOverrideRejected(body, partnerId, policyTemplateId)) {
    return studioError("forbidden", 403);
  }

  const result = await provisionLaunchpadSandbox({
    applicationName,
    displayName: String(body.display_name ?? applicationName).trim(),
    partnerId,
    policyTemplateId,
    returnUrl,
    idempotencyKey: body.idempotency_key
      ? String(body.idempotency_key)
      : `studio-${partnerId}-${policyTemplateId}-${applicationName}`,
  });

  if (!result.ok) {
    if (result.code === "return_url_rejected") {
      return launchpadError(
        LAUNCHPAD_PUBLIC_ERRORS.return_url_rejected,
        400,
        "Use an HTTPS callback on your domain, or http://localhost for local development only.",
      );
    }
    if (result.code === "policy_template_invalid") return studioError("policy_template_invalid", 400);
    if (result.code === "not_configured") return studioError("not_configured", 503);
    if (result.code === "conflict") {
      return launchpadError(
        LAUNCHPAD_PUBLIC_ERRORS.invalid_input,
        409,
        "That application name is already taken. Choose a different name and try again.",
      );
    }
    if (result.code === "invalid_input") {
      const detail = result.reason === "provision_invalid_input"
        ? "This create request does not match an earlier attempt. Refresh the page and try again."
        : "Check the application name and callback URL, then try again.";
      return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.invalid_input, 400, detail);
    }
    if (result.code === "provision_failed") {
      const detail = result.reason === "public_slug_conflict"
        ? "That application name is already taken. Choose a different name and try again."
        : "Sandbox creation failed on the server. Wait a moment and try again. If it keeps failing, contact support with the time of this attempt.";
      return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.provision_failed, 500, detail);
    }
    return studioError("provision_failed", 400);
  }

  if (
    !assertAuthoritativeProvisionBinding({
      partnerId,
      policyTemplateId,
      provisionedPartnerId: result.result.partner_id,
      provisionedPolicyId: result.result.policy_id,
    })
  ) {
    return studioError("policy_template_invalid", 400);
  }

  const mirror = await mirrorInstitutionalAuthorityAfterProvision({
    applicationId: result.result.application_id,
    partnerId: result.result.partner_id,
    logContext: "integration-studio/provision",
  });
  const trustExecution = buildTrustExecutionProvisionView({
    mode: resolveTrustExecutionAuthorityMode(),
    mirror,
  });

  const application = safeApplicationView({
    application_id: result.result.application_id,
    partner_id: result.result.partner_id,
    public_slug: result.result.public_slug,
    policy_id: result.result.policy_id,
    policy_version: result.result.policy_version,
    key_prefix: result.result.key_prefix,
    hosted_verify_url: result.result.hosted_verify_url,
    policy_template_id: policyTemplateId,
  });

  const docsRow: LaunchpadApplicationRow = {
    id: result.result.application_id,
    public_slug: result.result.public_slug,
    partner_id: result.result.partner_id,
    application_name: applicationName,
    display_name: String(body.display_name ?? applicationName).trim(),
    environment: "sandbox",
    policy_id: result.result.policy_id,
    policy_version: result.result.policy_version,
    policy_template_id: policyTemplateId,
    allowed_return_urls: [returnUrl],
    api_key_id: result.result.api_key_id || null,
    production_api_key_id: null,
    production_key_revealed_at: null,
    status: "active",
    idempotency_key: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const docs = buildLaunchpadIntegrationDocs(docsRow, result.result.key_prefix);
  const path_instructions = studioSnippetForApplication({
    partnerId: result.result.partner_id,
    policyId: result.result.policy_id,
    policyVersion: result.result.policy_version,
    publicSlug: result.result.public_slug,
    returnUrl,
  });

  if (!result.idempotencyReplay) {
    try {
      const sb = requireSupabaseAdmin();
      await recordLaunchpadActivity(sb, {
        applicationId: result.result.application_id,
        partnerId: result.result.partner_id,
        eventType: "application_provisioned",
        publicCode: "studio_sandbox_created",
        metadata: {
          source: "integration_studio",
          policy_template_id: policyTemplateId,
          idempotency_replay: false,
        },
      });
    } catch {
      // Audit must never leak provision details or fail the one-time key response.
    }
  }

  const apiKey = result.idempotencyReplay ? null : (result.apiKey ?? null);
  const res = launchpadJson({
    ok: true,
    environment: "sandbox",
    self_serve_production: false,
    idempotency_replay: result.idempotencyReplay,
    application,
    trust_execution: trustExecution,
    api_key: apiKey,
    docs,
    path_instructions,
    production_upgrade: "Upgrade to Production after readiness review",
    production_href: launchpadResumeHref(application.application_id),
    activation: partnerActivationPublicView(),
    resume_href: launchpadResumeHref(application.application_id),
  });

  if (apiKey && result.result.api_key_id) {
    const sig = await issuePartnerConsoleSessionToken({
      partnerId: result.result.partner_id,
      apiKeyId: result.result.api_key_id,
      environment: "sandbox",
    });
    if (sig) attachPartnerConsoleSessionCookie(res, sig);
  }

  return res;
}
