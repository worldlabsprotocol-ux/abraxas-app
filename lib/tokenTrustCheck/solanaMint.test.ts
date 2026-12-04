import { expect, it, vi } from "vitest";
import { decodeMint, inspectSolanaMint, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@/lib/tokenTrustCheck/solanaMint";

const address = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
function account(owner = TOKEN_PROGRAM_ID) {
  const data = Buffer.alloc(82);
  data.writeBigUInt64LE(9007199254740993n, 36);
  data[44] = 6;
  data[45] = 1;
  return { data, owner, executable: false, lamports: 1 };
}

it("distinguishes both token programs and preserves exact supply and absent authorities", () => {
  expect(decodeMint(address, 42, account())).toMatchObject({
    program: "SPL Token", supply_base_units: "9007199254740993", decimals: 6,
    mint_authority: null, freeze_authority: null,
  });
  expect(decodeMint(address, 42, account(TOKEN_2022_PROGRAM_ID)).program).toBe("Token-2022");
});

it("fails closed on missing, foreign-owned and malformed accounts", () => {
  expect(() => decodeMint(address, 42, null)).toThrow();
  expect(() => decodeMint(address, 42, account("11111111111111111111111111111111"))).toThrow();
  const invalid = account();
  invalid.data[45] = 0;
  expect(() => decodeMint(address, 42, invalid)).toThrow();
});

it("preserves Token-2022 extension names and rejects truncated extension values", () => {
  const mint = account(TOKEN_2022_PROGRAM_ID);
  mint.data = Buffer.concat([mint.data, Buffer.alloc(84), Buffer.from([9, 0, 0, 0])]);
  mint.data[165] = 1;
  expect(decodeMint(address, 42, mint).extensions).toEqual(["NonTransferable"]);
  mint.data[168] = 1;
  expect(() => decodeMint(address, 42, mint)).toThrow("Incomplete extension data");
});

it("rejects replies that do not match the RPC request", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    jsonrpc: "2.0", id: "getAccountInfo", result: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d",
  })));
  try {
    await expect(inspectSolanaMint(address)).rejects.toThrow("Invalid Solana RPC response");
  } finally {
    vi.unstubAllGlobals();
  }
});
