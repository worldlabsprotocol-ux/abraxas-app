import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/partner/launchpad/apiHelpers", () => ({ enforceLaunchpadRateLimit: async () => null }));

import { GET } from "./route";
import { DEVNET_GENESIS } from "@/lib/solana/devnetProofUpgrade";

const request = {} as Parameters<typeof GET>[0];
const originalFetch = global.fetch;
const originalRpc = process.env.ABRAXAS_DEVNET_RPC_URL;

afterEach(() => {
  global.fetch = originalFetch;
  if (originalRpc === undefined) delete process.env.ABRAXAS_DEVNET_RPC_URL;
  else process.env.ABRAXAS_DEVNET_RPC_URL = originalRpc;
});

describe("server-only Devnet probe preparation", () => {
  it("fails closed when the secret RPC configuration is absent or malformed", async () => {
    delete process.env.ABRAXAS_DEVNET_RPC_URL;
    expect((await GET(request)).status).toBe(503);
    process.env.ABRAXAS_DEVNET_RPC_URL = "http://insecure.test/private-key";
    expect((await GET(request)).status).toBe(503);
  });

  it("returns a fresh finalized blockhash without disclosing the credential or submitting a transaction", async () => {
    process.env.ABRAXAS_DEVNET_RPC_URL = "https://rpc.example.test/?api-key=secret-value";
    const methods: string[] = [];
    global.fetch = vi.fn(async (_url, init) => {
      const body = JSON.parse(String(init?.body)); methods.push(body.method);
      return Response.json({ jsonrpc: "2.0", result: body.method === "getGenesisHash"
        ? DEVNET_GENESIS : { value: { blockhash: "fresh-blockhash", lastValidBlockHeight: 12345 } } });
    }) as typeof fetch;
    const response = await GET(request);
    const output = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(methods).toEqual(["getGenesisHash", "getLatestBlockhash"]);
    expect(output).toContain("fresh-blockhash");
    expect(output).not.toContain("secret-value");
  });

  it("rejects wrong genesis without returning a blockhash or the RPC credential", async () => {
    process.env.ABRAXAS_DEVNET_RPC_URL = "https://rpc.example.test/?api-key=secret-value";
    const fetcher = vi.fn(async () => Response.json({ jsonrpc: "2.0", result: "wrong-genesis" }));
    global.fetch = fetcher as typeof fetch;
    const response = await GET(request);
    const output = await response.text();
    expect(response.status).toBe(503);
    expect(output).not.toContain("secret-value");
    expect(output).not.toContain("wrong-genesis");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
