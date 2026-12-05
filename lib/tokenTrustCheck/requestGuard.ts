import "server-only";
import { checkUpstashRateLimitWithPrefix } from "@/lib/partner/partnerFlowUpstashStore";
import { tokenTrustCheckDailyLimit, tokenTrustQuotaProvider } from "./config";

export async function reserveTokenAssessment() {
  const quota = tokenTrustQuotaProvider();
  if (!quota) throw new Error("token_trust_quota_not_configured");
  if (quota.provider === "postgres") {
    const { reservePostgresTokenAssessment } = await import("./postgresQuota");
    return reservePostgresTokenAssessment(quota.connectionString);
  }

  const dailyLimit = tokenTrustCheckDailyLimit();
  if (dailyLimit === null) throw new Error("token_trust_quota_not_configured");
  const prefix = "abraxas-token-trust-check-v1";
  for (const [bucketKey, limit, windowSec] of [
    ["global-minute", Math.min(10, dailyLimit), 60],
    ["global-day", dailyLimit, 86400],
  ] as const) {
    const result = await checkUpstashRateLimitWithPrefix({ prefix, bucketKey, limit, windowSec, failClosedOnTimeout: true });
    if (!result.allowed) return result;
  }
  return { allowed: true } as const;
}

export async function readAssessmentBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let length = 0;
  let body = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(body + decoder.decode()) as unknown;
    length += value.byteLength;
    if (length > 1024) {
      void reader.cancel().catch(() => {});
      throw new RangeError("assessment_body_too_large");
    }
    body += decoder.decode(value, { stream: true });
  }
}
