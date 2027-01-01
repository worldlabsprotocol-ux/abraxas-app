import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import {
  buildWalletScopedTrustExecutionMessage,
  normalizeAgentPrincipal,
  parseWalletScopedTrustExecutionBinding,
  scopedTrustBindingMatchesChallengeRow,
  WALLET_AUTH_PURPOSE_TRUST_EXECUTION,
} from "./scopedExecutionEnvelope";

describe("scopedExecutionEnvelope adversarial", () => {
  const walletAddress = Keypair.generate().publicKey.toBase58();
  const base = {
    domain: "adversarial.abraxas.test",
    audience: WALLET_AUTH_PURPOSE_TRUST_EXECUTION,
    walletAddress,
    uri: "https://adversarial.abraxas.test/trust",
    solanaNetwork: "devnet",
    nonce: "nonce-adv",
    issuedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2099-01-01T00:00:00.000Z",
    requestId: "wsc_adv",
    origin: "https://adversarial.abraxas.test",
    partnerId: "partner-adv",
    applicationId: "00000000-0000-4000-8000-00000000adv1",
    action: "partner_flow:evaluate",
    resource: "abraxas:trust:adv",
    policyId: "policy-adv",
  };

  it("rejects malformed agent_principal tokens", () => {
    expect(normalizeAgentPrincipal("")).toBeNull();
    expect(normalizeAgentPrincipal("agent with spaces")).toBeNull();
    expect(normalizeAgentPrincipal("a".repeat(129))).toBeNull();
    expect(normalizeAgentPrincipal("valid-agent:v1@partner")).toBe("valid-agent:v1@partner");
  });

  it("fails binding match when parsed tenant drifts from challenge row", () => {
    const message = buildWalletScopedTrustExecutionMessage({
      ...base,
      agentPrincipal: "agent:A",
    });
    const parsed = parseWalletScopedTrustExecutionBinding(message);
    expect(parsed).toBeTruthy();
    expect(
      scopedTrustBindingMatchesChallengeRow(parsed!, {
        ...base,
        partnerId: "partner-other",
        applicationId: base.applicationId,
        action: base.action,
        policyId: base.policyId,
        walletAddress: base.walletAddress,
        nonce: base.nonce,
      }),
    ).toBe(false);
  });

  it("drops tampered agent line on re-parse when line is invalid", () => {
    const message = buildWalletScopedTrustExecutionMessage({
      ...base,
      agentPrincipal: "agent:good",
    });
    const tampered = message.replace("agent:good", "agent bad");
    const parsed = parseWalletScopedTrustExecutionBinding(tampered);
    expect(parsed).toBeTruthy();
    expect(parsed!.agentPrincipal).toBeNull();
  });
});