// FILE: lib/wallet/nativeSolanaSigningIdentity.ts
// Single authoritative signing-identity entry point for Abraxas native account (Solana).

export {
  describeSigningIdentityFailure,
  readInjectableWalletAddressBase58,
  readListedAdapterWalletAddressBase58,
  resolveSolanaSigningIdentity as resolveAuthoritativeNativeSolanaSigningIdentity,
  type ResolvedSolanaSigningIdentity,
  type ResolveSolanaSigningIdentityDiagnostic,
  type SolanaSigningIdentitySource,
} from "./resolveSolanaSigningIdentity";