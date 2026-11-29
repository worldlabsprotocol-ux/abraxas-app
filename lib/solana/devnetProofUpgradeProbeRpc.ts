// Read-only RPC preparation for the signing-only probe. No transaction is sent here.
export type ProbeBlockhash = { blockhash: string; lastValidBlockHeight: number };

type Options = {
  endpoints: readonly string[];
  expectedGenesis: string;
  fetcher?: typeof fetch;
  wait?: (milliseconds: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  maxAttempts?: number;
};

const DEFAULT_ATTEMPTS = 3;
const MAX_WAIT_MS = 25_000;

function retryAfterMs(value: string | null, now: number): number | null {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

export function createProbeRpcPreparation(options: Options): () => Promise<ProbeBlockhash> {
  const fetcher = options.fetcher ?? fetch;
  const wait = options.wait ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const now = options.now ?? Date.now;
  const maxAttempts = options.maxAttempts ?? DEFAULT_ATTEMPTS;
  if (!options.endpoints.length || maxAttempts < 1 || maxAttempts > 5)
    throw Error("Invalid Devnet probe RPC configuration");
  let inFlight: Promise<ProbeBlockhash> | null = null;

  async function prepare(): Promise<ProbeBlockhash> {
    for (let endpointIndex = 0; endpointIndex < options.endpoints.length; endpointIndex++) {
      const endpoint = options.endpoints[endpointIndex];
      let waited = 0;
      const call = async (method: "getGenesisHash" | "getLatestBlockhash"): Promise<unknown> => {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          let response: Response;
          try {
            response = await fetcher(endpoint, {
              method: "POST", headers: { "content-type": "application/json" }, cache: "no-store",
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method,
                params: method === "getLatestBlockhash" ? [{ commitment: "finalized" }] : [] }),
            });
          } catch {
            throw Error(`Devnet RPC endpoint ${endpointIndex + 1} ${method} is unavailable; retry later`);
          }
          const body = await response.json().catch(() => null) as
            { result?: unknown; error?: { code?: number } } | null;
          const limited = response.status === 429 || body?.error?.code === 429;
          if (response.ok && body && !body.error && body.result !== undefined) return body.result;
          if (!limited && response.status < 500)
            throw Error(`Devnet RPC endpoint ${endpointIndex + 1} ${method} failed; retry later`);
          if (attempt + 1 >= maxAttempts) break;
          const jitter = Math.floor(Math.max(0, Math.min(1, random())) * 250);
          const exponential = Math.min(4000, 500 * 2 ** attempt) + jitter;
          const retryAfter = retryAfterMs(response.headers.get("retry-after"), now());
          const delay = Math.max(exponential, retryAfter ?? 0);
          if (waited + delay > MAX_WAIT_MS) break;
          waited += delay;
          await wait(delay);
        }
        throw Error(`Devnet RPC endpoint ${endpointIndex + 1} ${method} is rate-limited or unavailable after ${maxAttempts} attempts; retry later`);
      };
      try {
        const genesis = await call("getGenesisHash");
        if (genesis !== options.expectedGenesis)
          throw Error(`Wrong Devnet genesis at RPC endpoint ${endpointIndex + 1}`);
        // Fetch the blockhash only after this endpoint's genesis has been verified.
        const result = await call("getLatestBlockhash") as
          { value?: { blockhash?: unknown; lastValidBlockHeight?: unknown } };
        const value = result?.value;
        if (typeof value?.blockhash !== "string" || !Number.isSafeInteger(value.lastValidBlockHeight))
          throw Error(`Devnet RPC endpoint ${endpointIndex + 1} returned an invalid blockhash`);
        return { blockhash: value.blockhash, lastValidBlockHeight: value.lastValidBlockHeight as number };
      } catch (error) {
        if (/Wrong Devnet genesis|invalid blockhash/.test(String(error))) throw error;
        if (endpointIndex + 1 === options.endpoints.length) throw error;
      }
    }
    throw Error("No verified Devnet RPC endpoint is available; retry later");
  }

  return () => {
    if (!inFlight) inFlight = prepare().finally(() => { inFlight = null; });
    return inFlight;
  };
}
