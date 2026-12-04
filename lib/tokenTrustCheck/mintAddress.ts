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
    let decoded = 0n;
    for (const char of mint) {
      const digit = base58Alphabet.indexOf(char);
      if (digit === -1) return false;
      decoded = decoded * 58n + BigInt(digit);
    }

    // Convert to bytes. Each leading base58 `1` represents a zero byte.
    const bytes: number[] = [];
    while (decoded > 0n) {
      bytes.unshift(Number(decoded & 0xffn));
      decoded >>= 8n;
    }

    const leadingZeroBytes = mint.match(/^1*/)?.[0].length ?? 0;
    return leadingZeroBytes + bytes.length === 32;
  } catch {
    return false;
  }
}
