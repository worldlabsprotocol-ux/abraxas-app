import { describe, expect, it, vi } from "vitest";
import { createProbeRpcPreparation } from "./devnetProofUpgradeProbeRpc";

const GENESIS = "approved-devnet-genesis";
const blockhash = { value: { blockhash: "fresh-blockhash", lastValidBlockHeight: 12345 } };
const rpc = (result: unknown, status = 200, retryAfter?: string) => new Response(
  JSON.stringify(status === 200 ? { jsonrpc: "2.0", result } :
    { jsonrpc: "2.0", error: { code: status } }),
  { status, headers: retryAfter ? { "retry-after": retryAfter } : undefined },
);
const method = (init?: RequestInit) => JSON.parse(String(init?.body)).method as string;

describe("signing-only Devnet RPC preparation", () => {
  it("retries a 429 using Retry-After, then obtains a fresh finalized blockhash", async () => {
    let genesisCalls = 0;
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (method(init) === "getGenesisHash") return ++genesisCalls === 1
        ? rpc(null, 429, "10") : rpc(GENESIS);
      return rpc(blockhash);
    }) as unknown as typeof fetch;
    const waits: number[] = [];
    const prepare = createProbeRpcPreparation({ endpoints: ["https://primary.test"],
      expectedGenesis: GENESIS, fetcher, wait: async ms => { waits.push(ms); }, random: () => 0 });
    await expect(prepare()).resolves.toEqual(blockhash.value);
    expect(waits).toEqual([10_000]);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(method(vi.mocked(fetcher).mock.calls[2][1])).toBe("getLatestBlockhash");
  });

  it("respects an HTTP-date Retry-After before retrying", async () => {
    let calls = 0;
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (method(init) === "getGenesisHash") return ++calls === 1
        ? rpc(null, 429, "Sun, 29 Nov 2026 00:00:02 GMT") : rpc(GENESIS);
      return rpc(blockhash);
    }) as unknown as typeof fetch;
    const waits: number[] = [];
    const prepare = createProbeRpcPreparation({ endpoints: ["https://primary.test"],
      expectedGenesis: GENESIS, fetcher, now: () => Date.parse("Sun, 29 Nov 2026 00:00:00 GMT"),
      wait: async ms => { waits.push(ms); }, random: () => 0 });
    await expect(prepare()).resolves.toEqual(blockhash.value);
    expect(waits).toEqual([2000]);
  });

  it("deduplicates concurrent preparation", async () => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (method(init) === "getGenesisHash") { await gate; return rpc(GENESIS); }
      return rpc(blockhash);
    }) as unknown as typeof fetch;
    const prepare = createProbeRpcPreparation({ endpoints: ["https://primary.test"],
      expectedGenesis: GENESIS, fetcher });
    const first = prepare();
    expect(prepare()).toBe(first);
    release();
    await expect(first).resolves.toEqual(blockhash.value);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("uses an explicitly configured fallback only after independently checking its genesis", async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("primary")) return rpc(null, 503);
      return rpc(method(init) === "getGenesisHash" ? GENESIS : blockhash);
    }) as unknown as typeof fetch;
    const prepare = createProbeRpcPreparation({ endpoints: ["https://primary.test", "https://fallback.test"],
      expectedGenesis: GENESIS, fetcher, wait: async () => {}, random: () => 0, maxAttempts: 2 });
    await expect(prepare()).resolves.toEqual(blockhash.value);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(method(vi.mocked(fetcher).mock.calls[2][1])).toBe("getGenesisHash");
    expect(method(vi.mocked(fetcher).mock.calls[3][1])).toBe("getLatestBlockhash");
  });

  it("fails closed on wrong genesis without fetching a blockhash or trying another endpoint", async () => {
    const fetcher = vi.fn(async () => rpc("wrong-genesis")) as unknown as typeof fetch;
    const prepare = createProbeRpcPreparation({ endpoints: ["https://primary.test", "https://fallback.test"],
      expectedGenesis: GENESIS, fetcher });
    await expect(prepare()).rejects.toThrow("Wrong Devnet genesis");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("reports exhausted 429 retries without opening a wallet or returning a stale blockhash", async () => {
    const fetcher = vi.fn(async () => rpc(null, 429, "1")) as unknown as typeof fetch;
    const waits: number[] = [];
    const prepare = createProbeRpcPreparation({ endpoints: ["https://primary.test"],
      expectedGenesis: GENESIS, fetcher, wait: async ms => { waits.push(ms); }, random: () => 0 });
    await expect(prepare()).rejects.toThrow("getGenesisHash is rate-limited or unavailable after 3 attempts; retry later");
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([1000, 1000]);
  });

  it("retries a rate-limited blockhash request and uses only the recovered result", async () => {
    let blockhashCalls = 0;
    const fetcher = vi.fn(async (_url: string, init?: RequestInit) => {
      if (method(init) === "getGenesisHash") return rpc(GENESIS);
      return ++blockhashCalls === 1 ? rpc(null, 429) : rpc(blockhash);
    }) as unknown as typeof fetch;
    const prepare = createProbeRpcPreparation({ endpoints: ["https://primary.test"],
      expectedGenesis: GENESIS, fetcher, wait: async () => {}, random: () => 0 });
    await expect(prepare()).resolves.toEqual(blockhash.value);
    expect(blockhashCalls).toBe(2);
  });
});
