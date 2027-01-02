import { NextRequest, NextResponse } from "next/server";
import { requireAccountSession } from "@/lib/auth/accountSession";
import { assertNativeAuthEnabled } from "@/lib/auth/nativeAccount/apiGate";
import { nativeAccountMemoryStoreEnabled } from "@/lib/auth/nativeAccount/featureFlag";
import { requirePersistenceAdmin } from "@/lib/persistence/admin";
import { isNativeAccountDirectPostgresEnabled } from "@/lib/persistence/nativeAccountPg";
import { queryAbraxasPg } from "@/lib/persistence/pgPool";

export const dynamic = "force-dynamic";

const partnerPattern = /^[a-z0-9][a-z0-9_-]{0,127}$/i;
const accountPattern = /^abx_ac_[0-9a-f]{32}$/;
const invitationPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function respond(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function failure(code: string, status: number) {
  return respond({ ok: false, code }, status);
}

async function execute(req: NextRequest, action: string, partner: string | null,
  target: string | null = null, role: string | null = null, invitation: string | null = null) {
  if (action !== "inbox" && !action.startsWith("review_") && (!partner || !partnerPattern.test(partner))) return failure("invalid_input", 400);

  try {
    const disabled = assertNativeAuthEnabled();
    if (disabled || nativeAccountMemoryStoreEnabled()) return failure("team_unavailable", 503);
    const auth = await requireAccountSession(req);
    if (!auth.ok) return failure("sign_in_required", 401);

    if (action.startsWith("review_")) {
      const args = { p_scope: "customer", p_actor: auth.session.accountId,
        p_action: action.slice("review_".length), p_id: invitation };
      let outcome: { ok: boolean; code?: string } | null;
      if (isNativeAccountDirectPostgresEnabled()) {
        const { rows } = await queryAbraxasPg<{ result: typeof outcome }>(
          "select public.abraxas_recovery_review($1,$2,$3,$4::uuid) as result",
          [args.p_scope, args.p_actor, args.p_action, args.p_id],
        );
        outcome = rows[0]?.result ?? null;
      } else {
        const { data, error } = await requirePersistenceAdmin().rpc("abraxas_recovery_review", args);
        if (error) return failure("team_unavailable", 503);
        outcome = data;
      }
      if (!outcome) return failure("team_unavailable", 503);
      return respond(outcome, outcome.ok ? 200 : outcome.code === "denied" ? 403 : 409);
    }
    if (action.startsWith("recovery_")) {
      const args = { p_scope: "customer", p_tenant: partner, p_actor: auth.session.accountId,
        p_action: action.slice("recovery_".length), p_ref: target, p_id: invitation };
      let outcome: { ok: boolean; code?: string } | null;
      if (isNativeAccountDirectPostgresEnabled()) {
        const { rows } = await queryAbraxasPg<{ result: typeof outcome }>(
          "select public.abraxas_owner_recovery_intake($1,$2,$3,$4,$5,$6::uuid) as result",
          [args.p_scope, args.p_tenant, args.p_actor, args.p_action, args.p_ref, args.p_id],
        );
        outcome = rows[0]?.result ?? null;
      } else {
        const { data, error } = await requirePersistenceAdmin().rpc("abraxas_owner_recovery_intake", args);
        if (error) return failure("team_unavailable", 503);
        outcome = data;
      }
      if (!outcome) return failure("team_unavailable", 503);
      return respond(outcome, outcome.ok ? 200 : outcome.code === "denied" ? 403 : 409);
    }
    if (action.startsWith("ownership_")) {
      const operation = action.slice("ownership_".length);
      const args = { p_actor: auth.session.accountId, p_action: operation, p_partner: partner,
        p_target: target, p_id: invitation };
      let outcome: { ok: boolean; code?: string } | null;
      if (isNativeAccountDirectPostgresEnabled()) {
        const { rows } = await queryAbraxasPg<{ result: typeof outcome }>(
          "select public.abraxas_organization_handover($1,$2,$3,$4,$5::uuid) as result",
          [args.p_actor, operation, partner, target, invitation],
        );
        outcome = rows[0]?.result ?? null;
      } else {
        const { data, error } = await requirePersistenceAdmin().rpc("abraxas_organization_handover", args);
        if (error) return failure("team_unavailable", 503);
        outcome = data;
      }
      if (!outcome) return failure("team_unavailable", 503);
      return respond(outcome, outcome.ok ? 200 : outcome.code === "denied" ? 403 : 409);
    }
    const args = {
      p_actor: auth.session.accountId, p_action: action, p_partner: partner,
      p_target: target, p_role: role, p_invite: invitation,
    };
    let result: { ok: boolean; code?: string } | null;
    if (isNativeAccountDirectPostgresEnabled()) {
      const { rows } = await queryAbraxasPg<{ result: typeof result }>(
        "select public.abraxas_partner_team($1,$2,$3,$4,$5,$6::uuid) as result",
        [args.p_actor, action, partner, target, role, invitation],
      );
      result = rows[0]?.result ?? null;
    } else {
      const { data, error } = await requirePersistenceAdmin().rpc("abraxas_partner_team", args);
      if (error) return failure("team_unavailable", 503);
      result = data;
    }
    if (!result) return failure("team_unavailable", 503);
    return respond(result, result.ok ? 200 : result.code === "denied" ? 403 : 409);
  } catch {
    return failure("team_unavailable", 503);
  }
}

export function GET(req: NextRequest) {
  const partner = req.nextUrl.searchParams.get("partner");
  const view = req.nextUrl.searchParams.get("view");
  if (view === "recovery_review") return execute(req, "review_list", null);
  const action = view === "recovery" ? "recovery_list" : view === "ownership" ? "ownership_list" : partner === null ? "inbox" : "list";
  return execute(req, action, partner);
}

export async function POST(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin ||
    req.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return failure("denied", 403);
  }

  const body: unknown = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return failure("invalid_input", 400);
  const { action, partner, target, role, invitation } = body as Record<string, unknown>;
  if (action === "review_approve" || action === "review_reject") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, null, null, null, invitation);
  }
  if (typeof partner !== "string") return failure("invalid_input", 400);
  if (action === "recovery_submit") {
    if (typeof target !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/.test(target)) return failure("invalid_input", 400);
    return execute(req, action, partner, target);
  }
  if (action === "recovery_cancel") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, partner, null, null, invitation);
  }
  if (action === "ownership_propose") {
    if (typeof target !== "string" || !accountPattern.test(target)) return failure("invalid_input", 400);
    return execute(req, action, partner, target);
  }
  if (action === "ownership_approve" || action === "ownership_complete" || action === "ownership_cancel") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, partner, null, null, invitation);
  }
  if (action === "accept" || action === "decline" || action === "cancel") {
    if (typeof invitation !== "string" || !invitationPattern.test(invitation)) return failure("invalid_input", 400);
    return execute(req, action, partner, null, null, invitation);
  }
  if (action !== "invite" && action !== "change_role" && action !== "revoke") return failure("invalid_input", 400);
  if (typeof target !== "string" || !accountPattern.test(target)) return failure("invalid_input", 400);
  if (action === "revoke") return execute(req, action, partner, target);
  if (role !== "admin" && role !== "operator") return failure("invalid_input", 400);
  return execute(req, action, partner, target, role);
}
