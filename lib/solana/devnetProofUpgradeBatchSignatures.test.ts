import { Buffer } from "buffer";
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, VersionedTransaction, TransactionMessage } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import {
  assertWalletSignedAt,
  assertWalletSignedBatch,
  buildUnsignedMemoProbe,
  cloneUnsignedTransactions,
  COMPUTE_BUDGET_PROGRAM,
  legacyTransactionFromReviewed,
  messageDifference,
  messageWireFormat,
  reviewBatchMessages,
  signAndVerifyTransactionsSequentially,
  signTransactionsExactly,
} from "./devnetProofUpgradeBatchSignatures";

const memo = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const founder = Keypair.generate();
const blockhash = Keypair.generate().publicKey.toBase58();

function batch() {
  return Array.from({ length: 8 }, (_, index) => new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
    .add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from(`probe ${index}`) })));
}

describe("founder batch-sign verification", () => {
  it("preserves the exact eight production probe messages across legacy serialization and signing", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 8);
    const reviewed = reviewBatchMessages(transactions);
    expect(new Set(reviewed.map(item => Buffer.from(item.bytes).toString("hex"))).size).toBe(8);
    for (const [index, transaction] of transactions.entries()) {
      const original = Buffer.from(transaction.serializeMessage());
      expect(original.equals(Buffer.from(reviewed[index].bytes))).toBe(true);
      expect(transaction.compileMessage().header.numRequiredSignatures).toBe(1);
      expect(transaction.feePayer?.equals(founder.publicKey)).toBe(true);
      expect(transaction.recentBlockhash).toBe(blockhash);
      expect(transaction.instructions).toHaveLength(3);
      expect(transaction.instructions[0].programId.equals(COMPUTE_BUDGET_PROGRAM)).toBe(true);
      expect(transaction.instructions[1].programId.equals(COMPUTE_BUDGET_PROGRAM)).toBe(true);
      expect(transaction.instructions[2].programId.equals(memo)).toBe(true);
      expect(transaction.instructions[2].keys).toHaveLength(0);
      expect(transaction.instructions[2].data.toString()).toBe(`Abraxas Devnet batch-sign probe ${index + 1}/8; never submit`);
      const decoded = Transaction.from(transaction.serialize({ requireAllSignatures: false, verifySignatures: false }));
      expect(Buffer.from(decoded.serializeMessage()).equals(original)).toBe(true);
    }
    const signed = transactions.map(tx => { tx.partialSign(founder); return Transaction.from(tx.serialize()); });
    expect(() => assertWalletSignedBatch(signed, reviewed, founder.publicKey)).not.toThrow();
  });

  it("rejects a modified exact probe message even when the wallet validly signs that modification", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 8);
    const reviewed = reviewBatchMessages(transactions);
    transactions[0].instructions[2].data = Buffer.from("changed memo", "utf8");
    transactions.forEach(tx => tx.partialSign(founder));
    expect(() => assertWalletSignedBatch(transactions, reviewed, founder.publicKey)).toThrow("instruction 3 data");
  });
  it("accepts eight exact messages signed in place by the founder", () => {
    const transactions = batch();
    const reviewed = reviewBatchMessages(transactions);
    transactions.forEach(tx => tx.partialSign(founder));
    expect(() => assertWalletSignedBatch(transactions, reviewed, founder.publicKey)).not.toThrow();
  });

  it("distinguishes incomplete, reordered, and incompatible wallet results", () => {
    const transactions = batch();
    const reviewed = reviewBatchMessages(transactions);
    transactions.forEach(tx => tx.partialSign(founder));
    expect(() => assertWalletSignedBatch(transactions.slice(1), reviewed, founder.publicKey)).toThrow("count");
    expect(() => assertWalletSignedBatch([...transactions].reverse(), reviewed, founder.publicKey)).toThrow("order");
    expect(() => assertWalletSignedBatch([{ ...transactions[0] }, ...transactions.slice(1)], reviewed, founder.publicKey))
      .toThrow("representation");
  });

  it("detects in-place blockhash and instruction changes against pre-sign bytes", () => {
    const transactions = batch();
    const reviewed = reviewBatchMessages(transactions);
    transactions[0].recentBlockhash = Keypair.generate().publicKey.toBase58();
    transactions.forEach(tx => tx.partialSign(founder));
    expect(() => assertWalletSignedBatch(transactions, reviewed, founder.publicKey)).toThrow("blockhash");

    const second = batch();
    const secondReview = reviewBatchMessages(second);
    second[0].instructions[0].data = Buffer.from("tampered");
    second.forEach(tx => tx.partialSign(founder));
    expect(() => assertWalletSignedBatch(second, secondReview, founder.publicKey))
      .toThrow(/fields=instruction 1 data, expected ix 1 dataLen=\d+, returned ix 1 dataLen=\d+; lengths=\d+\/\d+; first differing byte=\d+; SHA-256=[a-f0-9]{64}\/[a-f0-9]{64}/);
  });

  it("distinguishes added instructions and account-key changes without accepting them", () => {
    const added = batch();
    const addedReview = reviewBatchMessages(added);
    added[0].add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from("extra") }));
    added.forEach(tx => tx.partialSign(founder));
    expect(() => assertWalletSignedBatch(added, addedReview, founder.publicKey)).toThrow("instruction count");

    const changed = batch();
    const changedReview = reviewBatchMessages(changed);
    changed[0].instructions[0].keys.push({ pubkey: Keypair.generate().publicKey, isSigner: false, isWritable: false });
    changed.forEach(tx => tx.partialSign(founder));
    expect(() => assertWalletSignedBatch(changed, changedReview, founder.publicKey)).toThrow("account keys/order");
  });

  it("preserves the message through ordinary legacy signing and reconstruction", () => {
    const transactions = batch();
    const reviewed = reviewBatchMessages(transactions);
    const reconstructed = transactions.map(tx => {
      tx.partialSign(founder);
      return Transaction.from(tx.serialize());
    });
    expect(() => assertWalletSignedBatch(reconstructed, reviewed, founder.publicKey)).not.toThrow();
  });

  it("clones unsigned transactions so later instruction edits do not change reviewed bytes", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 2);
    const reviewed = reviewBatchMessages(transactions);
    const clones = cloneUnsignedTransactions(transactions);
    transactions[0].instructions[2].data = Buffer.from("mutated after review", "utf8");
    expect(Buffer.from(clones[0].serializeMessage()).equals(Buffer.from(reviewed[0].bytes))).toBe(true);
    expect(clones[0].instructions[2].data.toString()).not.toBe("mutated after review");
  });

  it("signs each transaction separately without changing the combined review contract", async () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 3);
    const reviewed = reviewBatchMessages(transactions);
    const signed = await signTransactionsExactly(async tx => {
      tx.partialSign(founder);
      return tx;
    }, transactions);
    expect(() => assertWalletSignedBatch(signed, reviewed, founder.publicKey)).not.toThrow();
  });

  it("rejects versioned wallet results before legacy message comparison", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
    const message = new TransactionMessage({
      payerKey: founder.publicKey,
      recentBlockhash: blockhash,
      instructions: [{ programId: memo, keys: [], data: Buffer.from("v0 probe") }],
    }).compileToV0Message();
    expect(() => assertWalletSignedBatch([new VersionedTransaction(message)], reviewed, founder.publicKey))
      .toThrow("versioned transaction");
  });

  it("reports versioned returned bytes and wallet batch hints without leaking memo text", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
    const message = new TransactionMessage({
      payerKey: founder.publicKey,
      recentBlockhash: blockhash,
      instructions: [{ programId: memo, keys: [], data: Buffer.from("v0 probe") }],
    }).compileToV0Message();
    const versioned = new VersionedTransaction(message).message.serialize();
    expect(messageWireFormat(versioned)).toBe("v0");
    const diff = messageDifference(reviewed[0].bytes, versioned);
    expect(diff).toContain("wire legacy->v0");
    expect(diff).toContain("walletSurface=signAllTransactions-batch-may-recompile");
    expect(diff).not.toContain("never submit");
  });

  it("flags phantom-style batch recompilation with structural field categories", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
    const replacement = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
      .add(SystemProgram.transfer({ fromPubkey: founder.publicKey, toPubkey: founder.publicKey, lamports: 1 }));
    replacement.partialSign(founder);
    const diff = messageDifference(reviewed[0].bytes, replacement.serializeMessage());
    expect(diff).toContain("account keys/order");
    expect(diff).toContain("instruction 1 program");
    expect(diff).toContain("instruction 1 data");
    expect(diff).toContain(SystemProgram.programId.toBase58());
    expect(diff).toContain("memo-instruction-absent");
    expect(diff).toContain(`expected ix 1 program=${COMPUTE_BUDGET_PROGRAM.toBase58()}`);
    expect(diff).toContain("walletSurface=signAllTransactions-batch-may-recompile");
  });

  it("verifies each sequential return before requesting the next signature", async () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 4);
    const reviewed = reviewBatchMessages(transactions);
    let calls = 0;
    const signed = await signAndVerifyTransactionsSequentially(async tx => {
      calls += 1;
      tx.partialSign(founder);
      return tx;
    }, transactions, reviewed, founder.publicKey);
    expect(calls).toBe(4);
    expect(signed).toHaveLength(4);
    expect(() => assertWalletSignedBatch(signed, reviewed, founder.publicKey)).not.toThrow();
  });

  it("ignores mutated transaction handles when sequential signing rebuilds from reviewed bytes", async () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 3);
    const reviewed = reviewBatchMessages(transactions);
    transactions[2].instructions[2].data = Buffer.from("must not reach wallet", "utf8");
    let calls = 0;
    const signed = await signAndVerifyTransactionsSequentially(async tx => {
      calls += 1;
      expect(tx.instructions[2].data.toString()).not.toBe("must not reach wallet");
      tx.partialSign(founder);
      return tx;
    }, transactions, reviewed, founder.publicKey);
    expect(calls).toBe(3);
    expect(() => assertWalletSignedBatch(signed, reviewed, founder.publicKey)).not.toThrow();
  });

  it("stops sequential signing immediately when the wallet changes a message mid-probe", async () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 3);
    const reviewed = reviewBatchMessages(transactions);
    let calls = 0;
    await expect(signAndVerifyTransactionsSequentially(async tx => {
      calls += 1;
      if (calls === 2) tx.instructions[2].data = Buffer.from("wallet-side change", "utf8");
      tx.partialSign(founder);
      return tx;
    }, transactions, reviewed, founder.publicKey)).rejects.toThrow("transaction message at 2");
    expect(calls).toBe(2);
  });

  it("tags sequential message mismatches with the sequential wallet surface", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
    transactions[0].instructions[2].data = Buffer.from("tampered", "utf8");
    transactions[0].partialSign(founder);
    expect(() => assertWalletSignedAt(transactions[0], reviewed[0], 1, founder.publicKey, "signTransaction-sequential"))
      .toThrow("walletSurface=signTransaction-sequential");
  });

  it("builds memo probes with authorized ComputeBudget before review", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
  const exact = Transaction.from(transactions[0].serialize({ requireAllSignatures: false, verifySignatures: false }));
  exact.partialSign(founder);
    expect(() => assertWalletSignedAt(exact, reviewed[0], 1, founder.publicKey, "signTransaction-sequential")).not.toThrow();
    const diff = messageDifference(reviewed[0].bytes, exact.serializeMessage());
    expect(diff).not.toContain("wallet-injected-compute-budget");
  });

  it("reports wallet-injected ComputeBudget on memo-only messages without accepting the mutation", () => {
    const transactions = batch();
    const reviewed = reviewBatchMessages(transactions);
    const replacement = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
      .add(ComputeBudgetProgram.setComputeUnitLimit(200_000));
    replacement.partialSign(founder);
    const diff = messageDifference(reviewed[0].bytes, replacement.serializeMessage(), "signTransaction-sequential");
    expect(diff).toContain(`wallet-injected-compute-budget-at-ix-1`);
    expect(diff).toContain("memo-instruction-absent");
    expect(diff).toContain(`returned ix 1 program=${COMPUTE_BUDGET_PROGRAM.toBase58()}`);
    expect(diff).toContain(`expected ix 1 dataLen=${transactions[0].instructions[0].data.length}`);
    expect(diff).toContain(`returned ix 1 dataLen=${ComputeBudgetProgram.setComputeUnitLimit(200_000).data.length}`);
    expect(() => assertWalletSignedAt(replacement, reviewed[0], 1, founder.publicKey, "signTransaction-sequential")).toThrow("transaction message at 1");
  });

  it("detects extra wallet ComputeBudget while authorized memo survives at a later index", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
    const extraBudget = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
      .add(ComputeBudgetProgram.setComputeUnitLimit(400_000))
      .add(...transactions[0].instructions);
    const diff = messageDifference(reviewed[0].bytes, extraBudget.serializeMessage());
    expect(diff).toContain("instruction count");
    expect(diff).toContain(`memo-instruction-reordered-expected-ix-3-returned-ix-4`);
  });

  it("rebuilds each sequential signing request from reviewed legacy message bytes", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 2);
    const reviewed = reviewBatchMessages(transactions);
    transactions[1].instructions[2].data = Buffer.from("stale mutable state", "utf8");
    const rebuilt = legacyTransactionFromReviewed(reviewed[1]);
    expect(Buffer.from(rebuilt.serializeMessage()).equals(Buffer.from(reviewed[1].bytes))).toBe(true);
    expect(rebuilt.instructions[2].data.toString()).toContain("batch-sign probe 2/2");
  });

  it("rejects a valid signature when only the blockhash changes", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
    const altered = legacyTransactionFromReviewed(reviewed[0]);
    altered.recentBlockhash = Keypair.generate().publicKey.toBase58();
    altered.partialSign(founder);
    expect(() => assertWalletSignedAt(altered, reviewed[0], 1, founder.publicKey)).toThrow("blockhash");
  });

  it("rejects a valid signature over an unauthorized message body", () => {
    const transactions = buildUnsignedMemoProbe(founder.publicKey, blockhash, 1);
    const reviewed = reviewBatchMessages(transactions);
    const unauthorized = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
      .add(ComputeBudgetProgram.setComputeUnitLimit(1));
    unauthorized.partialSign(founder);
    expect(() => assertWalletSignedAt(unauthorized, reviewed[0], 1, founder.publicKey))
      .toThrow(/transaction message at 1/);
  });

  it("distinguishes missing and invalid founder signatures without accepting either", () => {
    const transactions = batch();
    const reviewed = reviewBatchMessages(transactions);
    transactions.forEach(tx => tx.partialSign(founder));
    transactions[0].signatures[0].signature = null;
    expect(() => assertWalletSignedBatch(transactions, reviewed, founder.publicKey)).toThrow("omitted");
    transactions[0].signatures[0].signature = Buffer.alloc(64);
    expect(() => assertWalletSignedBatch(transactions, reviewed, founder.publicKey)).toThrow("invalid");
  });

  describe("single-transaction reviewed-byte verification for signReviewed()", () => {
    it("snapshots reviewed message bytes before single-transaction signing and rejects any returned byte mismatch", () => {
      const transaction = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
        .add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from("upgrade action") }));
      const reviewed = { bytes: Uint8Array.from(transaction.serializeMessage()), blockhash };
      transaction.partialSign(founder);
      expect(() => assertWalletSignedAt(transaction, reviewed, 1, founder.publicKey, "signTransaction-single")).not.toThrow();
    });

    it("detects when a single-transaction wallet changes instruction data", () => {
      const transaction = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
        .add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from("original action") }));
      const reviewed = { bytes: Uint8Array.from(transaction.serializeMessage()), blockhash };
      transaction.instructions[0].data = Buffer.from("mutated action");
      transaction.partialSign(founder);
      expect(() => assertWalletSignedAt(transaction, reviewed, 1, founder.publicKey, "signTransaction-single"))
        .toThrow(/instruction 1 data/);
    });

    it("rejects single-transaction wallet-side blockhash mutation with proof of valid signature over original message", () => {
      const transaction = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
        .add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from("action") }));
      const reviewed = { bytes: Uint8Array.from(transaction.serializeMessage()), blockhash };
      transaction.partialSign(founder);
      const signed = Transaction.from(transaction.serialize());
      signed.recentBlockhash = Keypair.generate().publicKey.toBase58();
      expect(() => assertWalletSignedAt(signed, reviewed, 1, founder.publicKey, "signTransaction-single"))
        .toThrow("blockhash");
    });

    it("surfaces the wallet surface name (signTransaction-single) in error messages for diagnostics", () => {
      const transaction = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
        .add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from("action") }));
      const reviewed = { bytes: Uint8Array.from(transaction.serializeMessage()), blockhash };
      transaction.instructions[0].data = Buffer.from("changed");
      transaction.partialSign(founder);
      const error = () => assertWalletSignedAt(transaction, reviewed, 1, founder.publicKey, "signTransaction-single");
      expect(error).toThrow("walletSurface=signTransaction-single");
    });

    it("requires exact Ed25519 signature verification over reviewed message bytes, not modified bytes", () => {
      const transaction = new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
        .add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from("action") }));
      const reviewed = { bytes: Uint8Array.from(transaction.serializeMessage()), blockhash };
      transaction.partialSign(founder);
      const signed = transaction;
      const reviewedModified = { ...reviewed, bytes: Uint8Array.from(Buffer.from("modified")) };
      expect(() => assertWalletSignedAt(signed, reviewedModified, 1, founder.publicKey, "signTransaction-single"))
        .toThrow("transaction message at 1");
    });
  });
});

