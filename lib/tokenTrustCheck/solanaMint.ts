import "server-only";
import { PublicKey } from "@solana/web3.js";
import { isValidSolanaMint } from "./mintAddress";

export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
// Token-2022 ExtensionType discriminants. Unknown extensions stay visible by number.
const extensionNames = [
  "Uninitialized",
  "TransferFeeConfig",
  "TransferFeeAmount",
  "MintCloseAuthority",
  "ConfidentialTransferMint",
  "ConfidentialTransferAccount",
  "DefaultAccountState",
  "ImmutableOwner",
  "MemoTransfer",
  "NonTransferable",
  "InterestBearingConfig",
  "CpiGuard",
  "PermanentDelegate",
  "NonTransferableAccount",
  "TransferHook",
  "TransferHookAccount",
  null,
  null,
  "MetadataPointer",
  "TokenMetadata",
  "GroupPointer",
  "TokenGroup",
  "GroupMemberPointer",
  "TokenGroupMember",
  null,
  "ScaledUiAmountConfig",
  "PausableConfig",
  "PausableAccount",
  "PermissionedBurn",
];

async function readRpc(
  method: "getGenesisHash" | "getAccountInfo" | "getTokenLargestAccounts",
  params: unknown[],
) {
  const response = await fetch(process.env.TOKEN_TRUST_CHECK_SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: method, method, params }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new Error("Solana RPC request failed");
  const reply = await response.json();
  if (reply?.jsonrpc !== "2.0" || reply.id !== method || reply.error || !("result" in reply)) {
    throw new Error("Invalid Solana RPC response");
  }
  return reply.result;
}

export type HolderConcentrationObservation = {
  source: "solana_rpc";
  accounts_observed: number;
  largest_account_share: number | null;
  top10_share_of_supply: number | null;
};

function holderConcentrationFromLargestAccounts(
  supplyBaseUnits: string,
  value: { amount: string; address: string; decimals: number; uiAmountString?: string }[] | undefined,
): HolderConcentrationObservation {
  const supply = BigInt(supplyBaseUnits);
  const accounts = Array.isArray(value) ? value : [];
  if (supply <= 0n || accounts.length === 0) {
    return {
      source: "solana_rpc",
      accounts_observed: accounts.length,
      largest_account_share: null,
      top10_share_of_supply: null,
    };
  }
  let top10 = 0n;
  let largest = 0n;
  for (const account of accounts.slice(0, 10)) {
    if (typeof account?.amount !== "string" || !/^\d+$/.test(account.amount)) {
      return {
        source: "solana_rpc",
        accounts_observed: accounts.length,
        largest_account_share: null,
        top10_share_of_supply: null,
      };
    }
    const amount = BigInt(account.amount);
    top10 += amount;
    if (amount > largest) largest = amount;
  }
  const share = (part: bigint): number | null => {
    if (part < 0n || part > supply) return null;
    // Fixed-point ratio avoids Number overflow on large supplies.
    const scaled = Number((part * 1_000_000n) / supply);
    return Number.isFinite(scaled) ? scaled / 1_000_000 : null;
  };
  return {
    source: "solana_rpc",
    accounts_observed: Math.min(accounts.length, 10),
    largest_account_share: share(largest),
    top10_share_of_supply: share(top10),
  };
}

export async function inspectSolanaMint(mint: string) {
  if (!isValidSolanaMint(mint)) throw new Error("Invalid Solana address");
  if (await readRpc("getGenesisHash", []) !== MAINNET_GENESIS) throw new Error("Unexpected Solana network");
  const result = await readRpc("getAccountInfo", [mint, { commitment: "finalized", encoding: "base64" }]);
  const slot = result?.context?.slot;
  const account = result?.value;
  const encoded = account?.data?.[0];
  if (!Number.isSafeInteger(slot) || slot < 0 || account?.executable !== false ||
      !Array.isArray(account.data) || account.data.length !== 2 ||
      account.data[1] !== "base64" || typeof encoded !== "string") {
    throw new Error("Invalid Solana mint response");
  }
  const data = Buffer.from(encoded, "base64");
  if (data.toString("base64") !== encoded) throw new Error("Invalid mint encoding");
  const decoded = decodeMint(mint, slot, { owner: account.owner, executable: account.executable, data });
  let holder_concentration: HolderConcentrationObservation = {
    source: "solana_rpc",
    accounts_observed: 0,
    largest_account_share: null,
    top10_share_of_supply: null,
  };
  try {
    const largest = await readRpc("getTokenLargestAccounts", [mint, { commitment: "finalized" }]);
    holder_concentration = holderConcentrationFromLargestAccounts(
      decoded.supply_base_units,
      largest?.value,
    );
  } catch {
    // Mint inspection still succeeds; concentration remains unavailable.
  }
  return {
    ...decoded,
    holder_concentration,
    genesis_hash: MAINNET_GENESIS,
    observed_at: new Date().toISOString(),
  };
}

export function decodeMint(address: string, slot: number, account: { owner: string; executable: boolean; data: Buffer } | null) {
  if (!account || account.executable) throw new Error("Mint account unavailable");
  const token2022 = account.owner === TOKEN_2022_PROGRAM_ID;
  if (!token2022 && account.owner !== TOKEN_PROGRAM_ID) throw new Error("Unexpected mint owner");
  const { data } = account;
  const baseMintLength = 82;
  if ((!token2022 && data.length !== baseMintLength) || data.length < baseMintLength ||
      data.readUInt32LE(0) > 1 || data.readUInt32LE(46) > 1 || data[45] !== 1) {
    throw new Error("Invalid initialized mint data");
  }
  const extensions: string[] = [];
  if (data.length > baseMintLength) {
    // Extended mints carry the mint discriminator after 165 bytes of base data and padding.
    if (data.length <= 165 || data.length === 355 || data[165] !== 1) throw new Error("Invalid extended mint layout");
    for (let offset = 166; offset < data.length;) {
      if (data.length - offset < 4) throw new Error("Incomplete extension header");
      const type = data.readUInt16LE(offset);
      const length = data.readUInt16LE(offset + 2);
      offset += 4 + length;
      if (offset > data.length) throw new Error("Incomplete extension data");
      extensions.push(extensionNames[type] ?? `Unknown (${type})`);
    }
  }
  return {
    source: "solana_rpc" as const,
    network: "mainnet" as const,
    commitment: "finalized" as const,
    address,
    slot,
    program: token2022 ? "Token-2022" : "SPL Token",
    owner: account.owner,
    decimals: data[44],
    supply_base_units: data.readBigUInt64LE(36).toString(),
    mint_authority: data.readUInt32LE(0) ? new PublicKey(data.subarray(4, 36)).toBase58() : null,
    freeze_authority: data.readUInt32LE(46) ? new PublicKey(data.subarray(50, 82)).toBase58() : null,
    extensions,
  };
}

export type SolanaMintObservation = Awaited<ReturnType<typeof inspectSolanaMint>>;
