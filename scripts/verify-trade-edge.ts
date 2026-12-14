import { readFileSync } from "node:fs";
import { compareTradeEdge } from "../lib/tokenTrustCheck/tradeEdgeComparison";

async function main() {
  const path = process.argv[2];
  if (!path) throw Error("Pass a Trade Edge comparison JSON file");
  const result = await compareTradeEdge(JSON.parse(readFileSync(path, "utf8")));
  console.log(JSON.stringify(result, null, 2));
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Could not verify comparison");
  process.exitCode = 1;
});
