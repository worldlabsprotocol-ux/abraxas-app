import { appendFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const repository = "worldlabsprotocol-ux/abraxas-app";
const shaPattern = /^[a-f0-9]{40}$/;
const vercelBot = "vercel[bot]";
const publicUiCandidates = new Map([
  ["1066", "09110561f1b61a06ec190c01b9a22256be38f1da"],
  ["1070", "c4dc0ed6d521626f2db6f70ec79d33096b08d0ed"],
]);

export function isImmutablePreviewOrigin(value) {
  return typeof value === "string"
    && /^https:\/\/abraxas(?:-app)?-[a-z0-9]{9}-worldlabsprotocol-uxs-projects\.vercel\.app$/.test(value)
    && value === new URL(value).origin;
}

export async function resolveHostedPreview({ prNumber, actorId, operatorIds, get, expectedSha }) {
  const allowed = JSON.parse(operatorIds || "[]");
  if (!Array.isArray(allowed) || !allowed.includes(actorId) || !/^[1-9][0-9]*$/.test(actorId)) {
    throw new Error("Dispatch requires an approved operator on the existing allowlist");
  }
  if (!/^[1-9][0-9]{0,8}$/.test(prNumber)) throw new Error("Enter a valid pull request number");
  const pr = await get(`pulls/${prNumber}`);
  if (pr.state !== "open" || pr.base?.ref !== "main" || pr.base?.repo?.full_name !== repository
      || pr.head?.repo?.full_name !== repository || !shaPattern.test(pr.head?.sha ?? "")) {
    throw new Error("The target must be an open, same-repository PR to MAIN");
  }
  const sha = pr.head.sha;
  if (expectedSha && sha !== expectedSha) {
    throw new Error("The Preview must match the approved UI candidate SHA");
  }
  const deployments = await get(`deployments?sha=${sha}&environment=Preview&per_page=30`);
  for (const deployment of deployments) {
    if (deployment.sha !== sha || deployment.environment !== "Preview" || deployment.production_environment !== false
        || deployment.creator?.login !== vercelBot || !Number.isSafeInteger(deployment.id)) continue;
    const [status] = await get(`deployments/${deployment.id}/statuses?per_page=1`);
    if (status?.state === "success" && status.creator?.login === vercelBot
        && isImmutablePreviewOrigin(status.environment_url)) {
      return { sha, origin: status.environment_url };
    }
  }
  throw new Error("No successful immutable Vercel Preview was recorded for the current PR head");
}

export function expectedCandidateSha(suite, prNumber) {
  if (suite !== "public-ui") return undefined;
  const sha = publicUiCandidates.get(prNumber);
  if (!sha) throw new Error("The public UI suite requires a candidate pinned on MAIN");
  return sha;
}

async function main(env) {
  const { GITHUB_TOKEN, GITHUB_ACTOR_ID, GITHUB_ENV, ABRAXAS_MAIN_PREFLIGHT_OPERATOR_IDS, ACCEPTANCE_PR_NUMBER } = env;
  if (!GITHUB_TOKEN || !GITHUB_ENV) throw new Error("Trusted GitHub Actions metadata access is required");
  const get = async path => {
    const response = await fetch(`https://api.github.com/repos/${repository}/${path}`, {
      redirect: "error",
      headers: { authorization: `Bearer ${GITHUB_TOKEN}`, accept: "application/vnd.github+json" },
    });
    if (!response.ok) throw new Error(`GitHub metadata request returned HTTP ${response.status}`);
    return response.json();
  };
  const { sha, origin } = await resolveHostedPreview({
    expectedSha: expectedCandidateSha(env.ACCEPTANCE_SUITE, ACCEPTANCE_PR_NUMBER),
    prNumber: ACCEPTANCE_PR_NUMBER,
    actorId: GITHUB_ACTOR_ID,
    operatorIds: ABRAXAS_MAIN_PREFLIGHT_OPERATOR_IDS,
    get,
  });
  await appendFile(GITHUB_ENV, `PR1058_EXPECTED_SHA=${sha}\nLAUNCHPAD_STAGING_URL=${origin}\n`);
  console.log(`Selected trusted Vercel Preview for ${sha}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.env);
}
