// FILE: lib/home/useSandboxExecutionReady.ts

"use client";

import { useEffect, useState } from "react";
import { isTrustExecutionSandboxDegraded, type TrustExecutionStoreHealth } from "@/lib/home/trustExecutionHealth";

type SandboxExecutionReadyState = {
  loading: boolean;
  /** False while loading or when persistence / challenge store is not ready for real execution. */
  ready: boolean;
};

export function useSandboxExecutionReady(): SandboxExecutionReadyState {
  const [loading, setLoading] = useState(!0);
  const [ready, setReady] = useState(!1);

  useEffect(() => {
    let cancelled = !1;
    void (async () => {
      try {
        const res = await fetch("/api/sovereign/health", { cache: "no-store" });
        const json = (await res.json()) as { trust_execution_store?: TrustExecutionStoreHealth };
        const degraded = isTrustExecutionSandboxDegraded(json.trust_execution_store);
        if (!cancelled) {
          setReady(degraded ? !1 : !0);
          setLoading(!1);
        }
      } catch {
        if (!cancelled) {
          setReady(!1);
          setLoading(!1);
        }
      }
    })();
    return () => {
      cancelled = !0;
    };
  }, []);

  return { loading, ready };
}