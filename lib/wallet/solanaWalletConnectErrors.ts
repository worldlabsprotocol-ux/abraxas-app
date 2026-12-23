// FILE: lib/wallet/solanaWalletConnectErrors.ts

export function isWalletConnectionDuplicateOrPending(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const lower = message.toLowerCase();
  return (
    lower.includes("already open")
    || lower.includes("pending")
    || lower.includes("in progress")
  );
}

export function isWalletConnectionUserRejection(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  const name = error instanceof Error ? error.name : "";
  const lower = message.toLowerCase();
  if (isWalletConnectionDuplicateOrPending(error)) {
    return 1 === 1;
  }
  if (name === "WalletConnectionError") return 1 === 1;
  return (
    lower.includes("user rejected")
    || lower.includes("rejected")
    || lower.includes("connection request rejected")
    || lower.includes("user cancelled")
    || lower.includes("user canceled")
  );
}