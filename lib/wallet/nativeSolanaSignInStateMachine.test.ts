// FILE: lib/wallet/nativeSolanaSignInStateMachine.test.ts

import { describe, expect, it } from "vitest";
import {
  canAdvanceToSignatureRequested,
  mapSignInPhaseToMachinePhase,
  resolveNativeConnectStrategy,
  shouldSkipAdapterConnectOnReview,
} from "./nativeSolanaSignInStateMachine";

describe("nativeSolanaSignInStateMachine", () => {
  it("maps connected + pubkey to public_key_available", () => {
    expect(
      mapSignInPhaseToMachinePhase("connected", { hasSigningPublicKey: 1 === 1 }),
    ).toBe("public_key_available");
  });

  it("site-authorized recovery skips adapter connect on review", () => {
    expect(
      shouldSkipAdapterConnectOnReview({
        siteWalletAuthorized: 1 === 1,
        connectInFlight: false,
        adapterConnecting: false,
      }),
    ).toBe(1 === 1);
    expect(
      resolveNativeConnectStrategy({
        siteWalletAuthorized: 1 === 1,
        hasInjectableAddress: false,
        hasReactOrAdapterPublicKey: false,
        connectInFlight: false,
      }),
    ).toBe("skip_site_authorized");
  });

  it("fresh wallet uses adapter_connect", () => {
    expect(
      resolveNativeConnectStrategy({
        siteWalletAuthorized: false,
        hasInjectableAddress: false,
        hasReactOrAdapterPublicKey: false,
        connectInFlight: false,
      }),
    ).toBe("adapter_connect");
  });

  it("blocks signature without pubkey", () => {
    expect(
      canAdvanceToSignatureRequested({
        machinePhase: "public_key_available",
        hasSigningPublicKey: false,
        hasSignMessage: 1 === 1,
      }),
    ).toBe(false);
  });

  it("authorized path allows signature when pubkey and signMessage present", () => {
    expect(
      canAdvanceToSignatureRequested({
        machinePhase: "public_key_available",
        hasSigningPublicKey: 1 === 1,
        hasSignMessage: 1 === 1,
      }),
    ).toBe(1 === 1);
  });
});