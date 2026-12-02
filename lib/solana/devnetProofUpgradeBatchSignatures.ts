import { ComputeBudgetProgram, Message, PublicKey, Transaction, TransactionInstruction, VersionedTransaction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { sha256 } from "@noble/hashes/sha256";
import nacl from "tweetnacl";

export type ReviewedBatchMessage = { bytes: Uint8Array; blockhash: string | undefined };
export type MessageWireFormat = "empty" | "legacy" | "v0" | "unknown";

const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const COMPUTE_BUDGET_PROGRAM = ComputeBudgetProgram.programId;
/** Fixed Devnet probe / upgrade budget bytes reviewed before Phantom handoff (see Phantom priority-fee docs). */
export const PHANTOM_AUTHORIZED_COMPUTE_UNIT_LIMIT = 200_000;
export const PHANTOM_AUTHORIZED_COMPUTE_UNIT_PRICE_MICROLAMPORTS = 0;

export function authorizedComputeBudgetInstructions(): TransactionInstruction[] {
  return [
    ComputeBudgetProgram.setComputeUnitLimit({ units: PHANTOM_AUTHORIZED_COMPUTE_UNIT_LIMIT }),
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: PHANTOM_AUTHORIZED_COMPUTE_UNIT_PRICE_MICROLAMPORTS,
    }),
  ];
}

/** Prepend authorized ComputeBudget so Phantom skips wallet-side priority-fee injection. */
export function legacyTransactionWithAuthorizedComputeBudget(
  feePayer: PublicKey,
  blockhash: string,
  instructions: TransactionInstruction[],
): Transaction {
  return new Transaction({ feePayer, recentBlockhash: blockhash }).add(
    ...authorizedComputeBudgetInstructions(),
    ...instructions,
  );
}

function memoInstructionIndexes(message: Message): number[] {
  return message.compiledInstructions
    .map((ix, index) => ({ index, program: message.accountKeys[ix.programIdIndex] }))
    .filter(entry => entry.program.equals(MEMO_PROGRAM))
    .map(entry => entry.index + 1);
}

function computeBudgetInstructionIndexes(message: Message): number[] {
  return message.compiledInstructions
    .map((ix, index) => ({ index, program: message.accountKeys[ix.programIdIndex] }))
    .filter(entry => entry.program.equals(COMPUTE_BUDGET_PROGRAM))
    .map(entry => entry.index + 1);
}

export function messageWireFormat(bytes: Uint8Array): MessageWireFormat {
  if (!bytes.length) return "empty";
  if (bytes[0] === 0x80) return "v0";
  if (bytes[0] <= 127) return "legacy";
  return "unknown";
}

/** Deserialize unsigned legacy bytes so wallet adapters cannot mutate shared Transaction state. */
export function cloneUnsignedTransactions(transactions: Transaction[]): Transaction[] {
  return transactions.map(tx =>
    Transaction.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false })));
}

export function buildUnsignedMemoProbe(feePayer: PublicKey, blockhash: string, count: number): Transaction[] {
  if (!Number.isSafeInteger(count) || count < 1 || count > 8) throw Error("Invalid Memo probe count");
  return Array.from({ length: count }, (_, index) =>
    legacyTransactionWithAuthorizedComputeBudget(feePayer, blockhash, [
      new TransactionInstruction({
        programId: MEMO_PROGRAM,
        keys: [],
        data: Buffer.from(`Abraxas Devnet batch-sign probe ${index + 1}/${count}; never submit`, "utf8"),
      }),
    ]));
}

export function messageDifference(original: Uint8Array, returned: Uint8Array, walletSurface?: string): string {
  const fields: string[] = [];
  const beforeFormat = messageWireFormat(original);
  const afterFormat = messageWireFormat(returned);
  if (beforeFormat !== afterFormat) fields.push(`wire ${beforeFormat}->${afterFormat}`);
  else if (beforeFormat !== "legacy") fields.push(`wire ${beforeFormat}`);
  let before: Message | undefined;
  let after: Message | undefined;
  try {
    before = Message.from(original);
    after = Message.from(returned);
  } catch {
    fields.push("unparseable legacy message");
  }
  const same = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));
  if (before && after && (before.header.numRequiredSignatures !== after.header.numRequiredSignatures ||
      before.header.numReadonlySignedAccounts !== after.header.numReadonlySignedAccounts ||
      before.header.numReadonlyUnsignedAccounts !== after.header.numReadonlyUnsignedAccounts))
    fields.push("header");
  if (before && after && !before.accountKeys[0]?.equals(after.accountKeys[0])) fields.push("fee payer");
  if (before && after && (before.accountKeys.length !== after.accountKeys.length ||
      before.accountKeys.some((key, index) => !key.equals(after.accountKeys[index]))))
    fields.push("account keys/order");
  if (before && after && before.recentBlockhash !== after.recentBlockhash) fields.push("blockhash");
  if (before && after && before.instructions.length !== after.instructions.length) fields.push("instruction count");
  if (before && after) {
    const expectedMemo = memoInstructionIndexes(before);
    const returnedMemo = memoInstructionIndexes(after);
    const returnedBudget = computeBudgetInstructionIndexes(after);
    if (returnedBudget.length && !computeBudgetInstructionIndexes(before).length)
      fields.push(`wallet-injected-compute-budget-at-ix-${returnedBudget.join(",")}`);
    if (expectedMemo.length && !returnedMemo.length) fields.push("memo-instruction-absent");
    else if (expectedMemo.length && returnedMemo.some(ix => !expectedMemo.includes(ix)))
      fields.push(`memo-instruction-reordered-expected-ix-${expectedMemo.join(",")}-returned-ix-${returnedMemo.join(",")}`);
    if (after.compiledInstructions.length > before.compiledInstructions.length) {
      for (let index = before.compiledInstructions.length; index < after.compiledInstructions.length; index++) {
        const program = after.accountKeys[after.compiledInstructions[index].programIdIndex];
        fields.push(`extra instruction ${index + 1} program=${program.toBase58()}`);
      }
    }
  }
  before?.compiledInstructions.forEach((instruction, index) => {
    const replacement = after?.compiledInstructions[index];
    if (!replacement) return;
    const originalProgram = before?.accountKeys[instruction.programIdIndex];
    const returnedProgram = after?.accountKeys[replacement.programIdIndex];
    if (instruction.programIdIndex !== replacement.programIdIndex ||
        !originalProgram || !returnedProgram || !originalProgram.equals(returnedProgram)) {
      fields.push(`instruction ${index + 1} program`);
      if (returnedProgram) fields.push(`returned ix ${index + 1} program=${returnedProgram.toBase58()}`);
      if (originalProgram) fields.push(`expected ix ${index + 1} program=${originalProgram.toBase58()}`);
    }
    if (instruction.accountKeyIndexes.length !== replacement.accountKeyIndexes.length ||
        instruction.accountKeyIndexes.some((key, keyIndex) => key !== replacement.accountKeyIndexes[keyIndex]))
      fields.push(`instruction ${index + 1} account indices`);
    if (!same(instruction.data, replacement.data)) {
      fields.push(`instruction ${index + 1} data`);
      fields.push(`expected ix ${index + 1} dataLen=${instruction.data.length}`);
      fields.push(`returned ix ${index + 1} dataLen=${replacement.data.length}`);
    }
  });
  const structural = ["header", "account keys/order", "instruction count", "unparseable legacy message", "wire ",
    "wallet-injected-compute-budget", "memo-instruction-absent", "extra instruction"]
    .some(token => fields.some(field => field.includes(token)));
  const first = original.findIndex((byte, index) => byte !== returned[index]);
  const offset = first < 0 ? Math.min(original.length, returned.length) : first;
  const digest = (bytes: Uint8Array) => Buffer.from(sha256(bytes)).toString("hex");
  const surface = walletSurface ?? (structural ? "signAllTransactions-batch-may-recompile" : undefined);
  const hint = surface ? `; walletSurface=${surface}` : "";
  return `fields=${fields.join(", ") || "encoding"}; lengths=${original.length}/${returned.length}; first differing byte=${offset}; SHA-256=${digest(original)}/${digest(returned)}${hint}`;
}

// Snapshot messages before calling the adapter: some adapters return the same
// mutable Transaction instances that they were passed. Pass cloneUnsignedTransactions()
// first so Phantom only sees detached legacy transactions.
export function reviewBatchMessages(transactions: Transaction[]): ReviewedBatchMessage[] {
  return transactions.map(tx => ({
    bytes: Uint8Array.from(tx.serializeMessage()),
    blockhash: tx.recentBlockhash,
  }));
}

/** Rebuild the exact reviewed legacy message so the wallet cannot inherit mutated Transaction state. */
export function legacyTransactionFromReviewed(reviewed: ReviewedBatchMessage): Transaction {
  const message = Message.from(reviewed.bytes);
  const transaction = Transaction.populate(message);
  if (reviewed.blockhash && transaction.recentBlockhash !== reviewed.blockhash)
    throw Error("Reviewed blockhash does not match reviewed legacy message bytes");
  return transaction;
}

function isVersionedTransaction(value: unknown): value is VersionedTransaction {
  return value instanceof VersionedTransaction;
}

export async function signTransactionsExactly(
  signTransaction: (transaction: Transaction) => Promise<Transaction>,
  transactions: Transaction[],
): Promise<Transaction[]> {
  const cloned = cloneUnsignedTransactions(transactions);
  const signed: Transaction[] = [];
  for (const transaction of cloned) signed.push(await signTransaction(transaction));
  return signed;
}

function verifyWalletRequiredSignature(
  tx: Transaction,
  message: Uint8Array,
  requiredSigner: PublicKey,
  positionOneIndexed: number,
): void {
  const founder = tx.signatures.find(entry => entry.publicKey.equals(requiredSigner));
  if (!founder?.signature)
    throw Error(`Wallet omitted the required signature at ${positionOneIndexed}`);
  if (!nacl.sign.detached.verify(message, founder.signature, requiredSigner.toBytes()))
    throw Error(`Wallet returned an invalid required signature at ${positionOneIndexed}`);
  if (!tx.verifySignatures())
    throw Error(`Wallet omitted or invalidated another required signature at ${positionOneIndexed}`);
}

export function assertWalletSignedAt(
  signed: unknown,
  reviewed: ReviewedBatchMessage,
  positionOneIndexed: number,
  requiredSigner: PublicKey,
  walletSurface?: string,
): asserts signed is Transaction {
  if (isVersionedTransaction(signed))
    throw Error(`Wallet returned a versioned transaction at ${positionOneIndexed}; upgrade batches require legacy bytes`);
  if (!(signed instanceof Transaction))
    throw Error(`Wallet returned an unexpected transaction representation at ${positionOneIndexed}`);
  let message: Uint8Array;
  try { message = signed.serializeMessage(); }
  catch { throw Error(`Wallet returned an unreadable message at ${positionOneIndexed}`); }
  if (!Buffer.from(message).equals(Buffer.from(reviewed.bytes))) {
    if (signed.recentBlockhash !== reviewed.blockhash)
      throw Error(`Wallet changed the blockhash at ${positionOneIndexed}`);
    throw Error(`Wallet changed the transaction message at ${positionOneIndexed} (${messageDifference(reviewed.bytes, message, walletSurface)})`);
  }
  verifyWalletRequiredSignature(signed, message, requiredSigner, positionOneIndexed);
}

export async function signAndVerifyTransactionsSequentially(
  signTransaction: (transaction: Transaction) => Promise<Transaction>,
  transactions: Transaction[],
  reviewed: ReviewedBatchMessage[],
  requiredSigner: PublicKey,
): Promise<Transaction[]> {
  if (transactions.length !== reviewed.length)
    throw Error("Sequential signing count differs from reviewed count");
  const signed: Transaction[] = [];
  for (let index = 0; index < transactions.length; index++) {
    const unsigned = legacyTransactionFromReviewed(reviewed[index]);
    const returned = await signTransaction(unsigned);
    assertWalletSignedAt(returned, reviewed[index], index + 1, requiredSigner, "signTransaction-sequential");
    signed.push(returned);
  }
  return signed;
}

export function assertWalletSignedBatch(
  signed: unknown,
  reviewed: ReviewedBatchMessage[],
  requiredSigner: PublicKey,
): asserts signed is Transaction[] {
  if (!Array.isArray(signed) || signed.length !== reviewed.length)
    throw Error("Wallet batch count differs from reviewed count");
  for (let index = 0; index < reviewed.length; index++) {
    const tx = signed[index];
    if (isVersionedTransaction(tx))
      throw Error(`Wallet returned a versioned transaction at ${index + 1}; upgrade batches require legacy bytes`);
    if (!(tx instanceof Transaction))
      throw Error(`Wallet returned an unexpected transaction representation at ${index + 1}`);
    let message: Uint8Array;
    try { message = tx.serializeMessage(); }
    catch { throw Error(`Wallet returned an unreadable message at ${index + 1}`); }
    if (!Buffer.from(message).equals(Buffer.from(reviewed[index].bytes))) {
      if (tx.recentBlockhash !== reviewed[index].blockhash)
        throw Error(`Wallet changed the blockhash at ${index + 1}`);
      if (reviewed.some((item, other) => other !== index && Buffer.from(message).equals(Buffer.from(item.bytes))))
        throw Error(`Wallet changed transaction order at ${index + 1}`);
      throw Error(`Wallet changed the transaction message at ${index + 1} (${messageDifference(reviewed[index].bytes, message)})`);
    }
    verifyWalletRequiredSignature(tx, message, requiredSigner, index + 1);
  }
}
