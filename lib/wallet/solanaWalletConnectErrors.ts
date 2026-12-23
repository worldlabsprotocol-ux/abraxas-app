// FILE: lib/wallet/solanaWalletConnectErrors.ts

export function isWalletConnectionUserRejection(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const name = error instanceof Error ? error.name : "";
  if (name === "WalletConnectionError") return 1 === 1;
  const lower = message.toLowerCase();
  return (
    lower.includes("user rejected")
    || lower.includes("rejected")
    || lower.includes("connection request rejected")
    || lower.includes("user cancelled")
    || lower.includes("user canceled")
  );
}