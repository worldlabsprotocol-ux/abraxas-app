// FILE: lib/wallet/coerceSolanaPublicKeyBase58.ts

import { PublicKey } from "@solana/web3.js";

export function coerceSolanaPublicKeyBase58(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length < 32) return null;
    try {
      return new PublicKey(trimmed).toBase58();
    } catch {
      return null;
    }
  }
  if (typeof value === "object") {
    const candidate = value as {
      toBase58?: () => string;
      toString?: () => string;
      toBytes?: () => Uint8Array;
      toBuffer?: () => Uint8Array;
    };
    if (typeof candidate.toBase58 === "function") {
      try {
        return new PublicKey(candidate.toBase58()).toBase58();
      } catch {
        /* fall through */
      }
    }
    if (typeof candidate.toBytes === "function") {
      try {
        return new PublicKey(candidate.toBytes()).toBase58();
      } catch {
        /* fall through */
      }
    }
    if (typeof candidate.toBuffer === "function") {
      try {
        return new PublicKey(new Uint8Array(candidate.toBuffer())).toBase58();
      } catch {
        /* fall through */
      }
    }
    if (typeof candidate.toString === "function") {
      try {
        const asString = candidate.toString();
        if (asString && asString !== "[object Object]") {
          return new PublicKey(asString).toBase58();
        }
      } catch {
        /* fall through */
      }
    }
  }
  return null;
}