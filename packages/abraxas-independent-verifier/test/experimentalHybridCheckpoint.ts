import { createHash } from "node:crypto";
import { HYBRID_SUITE } from "../src/experimentalHybrid";
import type { ContinuityState } from "../src/experimentalHybridCheckpoint";
import { encode } from "./experimentalHybrid";
import { ids, signatures, successionFixture } from "./experimentalHybridSuccession";

const digest = (x: unknown) => createHash("sha256").update(encode(x)).digest("hex");
type Fixture = ReturnType<typeof successionFixture>;
type Policy = Fixture["next"];
type Step = Fixture["first"];

export function checkpointFixture(
  f: Fixture, floor: ContinuityState, policy: Policy,
  chain: Step[] | null, consumedApprovals: string[], issuedAt = f.now,
) {
  const body = {
    version: 1, suite: HYBRID_SUITE, state: { pin: policy.pin, consumedApprovals }, floorDigest: digest(floor),
    chainDigest: digest(chain), rootIds: ids(policy.keys), governanceIds: ids(f.governance),
    issuedAt, expiresAt: issuedAt + 100,
  };
  const transcript = (role: string) =>
    Buffer.concat([Buffer.from("abraxas:experimental-hybrid-checkpoint:v1:" + role + "\0"), encode(body)]);
  return { body, policy: policy.artifact, chain,
    root: signatures(transcript("root"), policy.keys), governance: signatures(transcript("governance"), f.governance) };
}
