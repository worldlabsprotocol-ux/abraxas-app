import { NextRequest, NextResponse } from "next/server";
import { resolveWorkforceIdentity } from "@/lib/admin/workforceIdentity";
import { buildPartnerFlowHealthReport } from "@/lib/partner/partnerFlowHealth";
import { requirePersistenceAdmin } from "@/lib/persistence/admin";

export const dynamic = "force-dynamic";

const identityPattern = /^staff_[0-9a-f]{64}$/;
const invitationPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function failure(code: string, status: number) {
  return respond({ ok: false, code }, status);
}

async function execute(req: NextRequest, action: string, target: string | null = null,
  role: string | null = null, invitation: string | null = null) {
  try {
    const actor = await resolveWorkforceIdentity(req);
    if (action === "access") {
      return respond({ authorized: Boolean(actor), method: actor ? "email" : null, strict: true,
        reason: actor ? "authorized" : "no_session" });
    }
    if (!actor) return failure("sign_in_required", 401);
    if (action.startsWith("review_")) {
      const { data, error } = await requirePersistenceAdmin().rpc("abraxas_recovery_review", {
        p_scope: "company", p_actor: actor.id, p_action: action.slice("review_".length), p_id: invitation,
      });
      if (error || !data) return failure("workforce_unavailable", 503);
      return respond(data, data.ok ? 200 : data.code === "denied" ? 403 : 409);
    }
    if (action.startsWith("recovery_")) {
      const { data, error } = await requirePersistenceAdmin().rpc("abraxas_owner_recovery_intake", {
        p_scope: "company", p_tenant: "company", p_actor: actor.id,
        p_action: action.slice("recovery_".length), p_ref: target, p_id: invitation,
      });
      if (error || !data) return failure("workforce_unavailable", 503);
      return respond(data, data.ok ? 200 : data.code === "denied" ? 403 : 409);
    }
    if (action.startsWith("ownership_")) {
      const { data, error } = await requirePersistenceAdmin().rpc("abraxas_workforce_handover", {
        p_actor: actor.id, p_action: action.slice("ownership_".length), p_target: target, p_id: invitation,
      });
      if (error || !data) return failure("workforce_unavailable", 503);
      return respond(data, data.ok ? 200 : data.code === "denied" ? 403 : 409);
    }
    const { data, error } = await requirePersistenceAdmin().rpc("abraxas_workforce", {
      p_actor: actor.id, p_action: action === "operations" ? "overview" : action,
      p_target: target, p_role: role, p_invite: invitation,
    });
    if (error || !data) return failure("workforce_unavailable", 503);
    if (!data.ok) return failure(data.code, data.code === "denied" ? 403 : 409);
    if (action === "operations") {
      if (data.role !== "owner" && data.role !== "administrator" && data.role !== "operations") {
        return failure("denied", 403);
      }
      const report = await buildPartnerFlowHealthReport(24);
      return respond({
        ok: true,
        window_hours: report.window_hours,
        generated_at: report.generated_at,
        observed_usage: report.sources.partner_api_usage ? "durable_sample"
          : report.sources.in_memory_telemetry ? "runtime_sample" : "unavailable",
        requests: report.telemetry.total_requests,
        errors: report.telemetry.error_total,
        rate_limited: report.telemetry.rate_limited_total,
        audit_persistence_failures: report.telemetry.audit_persistence_failures,
      });
    }
    return respond(action === "overview" ? { ...data, identity: actor } : data);
  } catch {
    return failure("workforce_unavailable", 503);
  }
}

export function GET(req: NextRequest) {
  const view = req.nextUrl.searchParams.get("view");
  if (view === "recovery_review") return execute(req, "review_list");
  if (view === "recovery") return execute(req, "recovery_list");
  if (view === "ownership") return execute(req, "ownership_list");
  return execute(req, view === "access" || view === "audit" || view === "operations" ? view : "overview");
}

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json") return failure("denied", 403);

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return failure("invalid_input", 400);
  const { action, target, role, invitation, confirmed } = body as Record<string, unknown>;
  if (action === "review_approve" || action === "review_reject") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, null, null, invitation);
  }
  if (action === "recovery_submit") {
    if (typeof target !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/.test(target)) return failure("invalid_input", 400);
    return execute(req, action, target);
  }
  if (action === "recovery_cancel") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, null, null, invitation);
  }
  if (action === "ownership_propose") {
    if (typeof target !== "string" || !identityPattern.test(target)) return failure("invalid_input", 400);
    return execute(req, action, target);
  }
  if (action === "ownership_approve" || action === "ownership_complete" || action === "ownership_cancel") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, null, null, invitation);
  }
  if (action === "accept" || action === "cancel") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, null, null, invitation);
  }
  if (action !== "invite" && action !== "change_role" && action !== "revoke") return failure("invalid_input", 400);
  if (typeof target !== "string" || !identityPattern.test(target) || confirmed !== true) return failure("invalid_input", 400);
  if (action === "revoke") return execute(req, action, target);
  if (role !== "administrator" && role !== "security" && role !== "operations" && role !== "auditor") {
    return failure("invalid_input", 400);
  }
  return execute(req, action, target, role);
}
