/**
 * Stage 1: Select Token
 * User input, validation, and CTA
 */

"use client";

import { useState } from "react";
import { isValidSolanaMint } from "@/lib/tokenTrustCheck/mintAddress";

interface TokenSelectionProps {
  onTokenSelected: (mint: string) => void;
  isLoading: boolean;
}

export function TokenSelection({ onTokenSelected, isLoading }: TokenSelectionProps) {
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);

  const handleCheck = () => {
    setInputError(null);

    if (!input.trim()) {
      setInputError("Paste a Solana mint address");
      return;
    }

    const trimmed = input.trim();
    if (!isValidSolanaMint(trimmed)) {
      setInputError("Invalid Solana token address");
      return;
    }

    onTokenSelected(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !isLoading) {
      handleCheck();
    }
  };

  return (
    <div className="space-y-6">
      {/* Title and Description */}
      <div>
        <h2 className="text-xl font-semibold text-gray-50">Check Token</h2>
        <p className="mt-2 text-sm text-gray-400">
          Paste a Solana token mint address to review available evidence from CoinGecko.
        </p>
      </div>

      {/* Input Field */}
      <div className="space-y-2">
        <label htmlFor="mint" className="block text-sm font-medium text-gray-300">Solana Mint Address</label>
        <input
          type="text"
          id="mint"
          placeholder="e.g., EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setInputError(null);
          }}
          onKeyDown={handleKeyDown}
          disabled={isLoading}
          className={`w-full rounded-lg border px-4 py-3 font-mono text-sm transition-colors ${
            inputError
              ? "border-red-500/50 bg-red-500/5 text-gray-50 placeholder-red-400/50"
              : "border-gray-700 bg-gray-900 text-gray-50 placeholder-gray-500 focus:border-blue-500 focus:outline-none"
          }`}
        />
        {inputError && <p className="text-xs text-red-400">{inputError}</p>}
      </div>

      {/* Primary CTA */}
      <button
        onClick={handleCheck}
        data-primary
        disabled={!input.trim() || isLoading}
        className={`w-full rounded-lg px-4 py-3 font-semibold transition-colors ${
          !input.trim() || isLoading
            ? "bg-gray-800 text-gray-500 cursor-not-allowed"
            : "bg-blue-600 text-white hover:bg-blue-700 active:bg-blue-800"
        }`}
      >
        {isLoading ? "Checking..." : "Check Token"}
      </button>

      {/* Help Text */}
      <div className="rounded-lg border border-gray-800 bg-gray-900/50 p-4">
        <p className="text-xs text-gray-400">
          <strong>Need a token to check?</strong>
          <br />
          Try: <code className="break-all font-mono text-gray-300">EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v</code> (USDC)
        </p>
      </div>
    </div>
  );
}
