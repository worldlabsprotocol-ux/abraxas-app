/**
 * Validate Solana token mint address using proper PublicKey decoding.
 * Solana addresses decode to 32 bytes.
 */
export function isValidSolanaMint(mint: string): boolean {
  if (typeof mint !== "string" || mint.length < 32 || mint.length > 44) return false;

  try {
    // Base58 alphabet
    const base58Alphabet =
      "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

    // Decode base58 to bytes
    let decoded = BigInt(0);
    for (const char of mint) {
      const digit = base58Alphabet.indexOf(char);
      if (digit === -1) return false;
      decoded = decoded * BigInt(58) + BigInt(digit);
    }

    // Convert to bytes. Each leading base58 `1` represents a zero byte.
    const bytes: number[] = [];
    while (decoded > BigInt(0)) {
      bytes.unshift(Number(decoded & BigInt(255)));
      decoded >>= BigInt(8);
    }

    const leadingZeroBytes = mint.match(/^1*/)?.[0].length ?? 0;
    return leadingZeroBytes + bytes.length === 32;
  } catch {
    return false;
  }
}
