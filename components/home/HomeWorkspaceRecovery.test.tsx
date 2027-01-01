// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useHomeWorkspaceSession } from "@/lib/home/useHomeWorkspaceSession";
import { useSandboxExecutionReady } from "@/lib/home/useSandboxExecutionReady";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const readiness = () => Response.json({ enabled: true, operational: true });
const overview = (id: string | null) => Response.json({
  native_account: { authenticated: Boolean(id), account_id: id, partner_membership_count: 0 },
  partner_console: { authenticated: false, partner_id: null, environment: null },
});

it("does not mistake a workspace lookup failure for a signed-out account", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(readiness())
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(readiness())
    .mockResolvedValueOnce(overview("account-a"));
  vi.stubGlobal("fetch", request);
  const { result } = renderHook(useHomeWorkspaceSession);
  await waitFor(() => expect(result.current.sessionUnavailable).toBe(true));
  expect(result.current.mode).toBe("native_unavailable");
  await act(() => result.current.refresh());
  expect(result.current.mode).toBe("needs_workspace");
  expect(result.current.overview?.native_account.account_id).toBe("account-a");
});

it("keeps the latest workspace account when the original lookup finishes late", async () => {
  let resolveFirst!: (response: Response) => void;
  const first = new Promise<Response>(resolve => { resolveFirst = resolve; });
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(readiness()).mockReturnValueOnce(first)
    .mockResolvedValueOnce(readiness()).mockResolvedValueOnce(overview("account-b")));
  const { result } = renderHook(useHomeWorkspaceSession);
  await act(() => result.current.refresh());
  await act(async () => { resolveFirst(overview("account-a")); await first; });
  expect(result.current.overview?.native_account.account_id).toBe("account-b");
});

it("keeps sandbox execution blocked until a new readiness check succeeds", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ trust_execution_store: {
      configured: true, scoped_challenge_store_ready: true, harness_receipt_table: true, sandbox_receipt_persistence_ready: true,
    } })));
  const { result } = renderHook(useSandboxExecutionReady);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.ready).toBe(false);
  act(() => result.current.retry());
  expect(result.current.ready).toBe(false);
  await waitFor(() => expect(result.current.ready).toBe(true));
});
