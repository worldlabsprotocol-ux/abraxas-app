"use client";
// FILE: components/home/HomeTrustExecutionAvailability.tsx

import { useEffect, useState } from "react";
import { StatusBanner } from "@/components/ui/StatusBanner";
import {
  TRUST_EXECUTION_DEGRADED_DETAIL,
  TRUST_EXECUTION_DEGRADED_HEADLINE,
} from "@/lib/home/experienceAbraxasCopy";
import { isTrustExecutionSandboxDegraded, type TrustExecutionStoreHealth } from "@/lib/home/trustExecutionHealth";

type SovereignHealthPayload = {
  tier?: string;
  checks?: { postgres?: string };
  trust_execution_store?: TrustExecutionStoreHealth;
};

function executionStoreDegraded(payload: SovereignHealthPayload): boolean {
  const store = payload.trust_execution_store;
  if (store) return isTrustExecutionSandboxDegraded(store);
  if (payload.tier === "UNCONFIGURED") return !0;
  if (payload.checks?.postgres === "skipped") return !0;
  return !1;
}

export function HomeTrustExecutionAvailability() {
  const [degraded, setDegraded] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = !1;
    void (async () => {
      try {
        const res = await fetch("/api/sovereign/health", { cache: "no-store" });
        const json = (await res.json()) as SovereignHealthPayload;
        if (!cancelled) setDegraded(executionStoreDegraded(json));
      } catch {
        if (!cancelled) setDegraded(!0);
      }
    })();
    return () => {
      cancelled = !0;
    };
  }, []);

  if (degraded !== !0) return null;

  return (
    <StatusBanner tone="info" title={TRUST_EXECUTION_DEGRADED_HEADLINE}>
      {TRUST_EXECUTION_DEGRADED_DETAIL}
    </StatusBanner>
  );
}