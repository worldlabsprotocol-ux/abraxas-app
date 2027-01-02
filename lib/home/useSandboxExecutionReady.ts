"use client";

import { useCallback, useEffect, useState } from "react";
import { isTrustExecutionSandboxDegraded, type TrustExecutionStoreHealth } from "@/lib/home/trustExecutionHealth";

export function useSandboxExecutionReady() {
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<{ attempt: number; ready: boolean } | null>(null);
  const retry = useCallback(() => setAttempt(current => current + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const res = await fetch("/api/sovereign/health", { cache: "no-store", signal: controller.signal });
        const json = (await res.json()) as { trust_execution_store?: TrustExecutionStoreHealth };
        if (!controller.signal.aborted) {
          setStatus({ attempt, ready: !isTrustExecutionSandboxDegraded(json.trust_execution_store) });
        }
      } catch {
        if (!controller.signal.aborted) setStatus({ attempt, ready: false });
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  return {
    loading: status?.attempt !== attempt,
    ready: status?.attempt === attempt && status.ready,
    retry,
  };
}
