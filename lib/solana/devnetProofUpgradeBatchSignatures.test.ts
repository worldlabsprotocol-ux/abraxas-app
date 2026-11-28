import { Buffer } from "buffer";
import { Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { describe, expect, it } from "vitest";
import { assertWalletSignedBatch, reviewBatchMessages } from "./devnetProofUpgradeBatchSignatures";

const memo = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
const founder = Keypair.generate();
const blockhash = Keypair.generate().publicKey.toBase58();

function batch() {
  return Array.from({ length: 8 }, (_, index) => new Transaction({ feePayer: founder.publicKey, recentBlockhash: blockhash })
    .add(new TransactionInstruction({ programId: memo, keys: [], data: Buffer.from(`probe ${index}`) })));
}

describe("founder batch-sign verification", () => {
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
      .toThrow(/fields=instruction 1 data; lengths=\d+\/\d+; first differing byte=\d+; SHA-256=[a-f0-9]{64}\/[a-f0-9]{64}/);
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

  it("distinguishes missing and invalid founder signatures without accepting either", () => {
    const transactions = batch();
    const reviewed = reviewBatchMessages(transactions);
    transactions.forEach(tx => tx.partialSign(founder));
    transactions[0].signatures[0].signature = null;
    expect(() => assertWalletSignedBatch(transactions, reviewed, founder.publicKey)).toThrow("omitted");
    transactions[0].signatures[0].signature = Buffer.alloc(64);
    expect(() => assertWalletSignedBatch(transactions, reviewed, founder.publicKey)).toThrow("invalid");
  });
});
