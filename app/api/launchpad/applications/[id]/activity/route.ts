// FILE: app/api/launchpad/applications/[id]/activity/route.ts

import { NextRequest } from "next/server";
import {
  launchpadError,
  launchpadJson,
  requireLaunchpadSession,
} from "@/lib/partner/launchpad/apiHelpers";
import { getLaunchpadApplicationForPartner } from "@/lib/partner/launchpad/resolveLaunchpadApplication.server";
import { LAUNCHPAD_PUBLIC_ERRORS } from "@/lib/partner/launchpad/publicErrors";
import { projectLaunchpadActivityEvent } from "@/lib/privacy/selectiveDisclosure";
import { launchpadUsesSovereignPostgres } from "@/lib/partner/launchpad/launchpadPersistence";

export const dynamic = "force-dynamic";

type RouteContext = { params: { id: string } };

export async function GET(req: NextRequest, { params }: RouteContext) {
  const auth = await requireLaunchpadSession(req);
  if (!auth.ok) return auth.response;

  const app = await getLaunchpadApplicationForPartner(params.id, auth.session.partnerId);
  if (!app) {
    return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.application_not_found, 404);
  }

  const requestedLimit = Number(req.nextUrl.searchParams.get("limit") ?? 50);
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0 ? Math.min(100, requestedLimit) : 50;
  const respond = (rows: Record<string, unknown>[]) => {
    const response = launchpadJson({ ok: true, events: rows.map(projectLaunchpadActivityEvent) });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };
  if (launchpadUsesSovereignPostgres()) {
    const { pgListLaunchpadActivity } = await import(
      "@/lib/partner/launchpad/sovereign/launchpadPgStore"
    );
    const rows = await pgListLaunchpadActivity(params.id, auth.session.partnerId, limit);
    return respond(rows as unknown as Record<string, unknown>[]);
  }
  const { requireSupabaseAdmin } = await import("@/lib/supabase/admin");
  const sb = requireSupabaseAdmin();
  const { data, error } = await sb
    .from("partner_launchpad_activity")
    .select("id, event_type, public_code, metadata, created_at")
    .eq("application_id", params.id)
    .eq("partner_id", auth.session.partnerId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) return launchpadError(LAUNCHPAD_PUBLIC_ERRORS.not_configured, 503);
  return respond(data ?? []);
}
