import { readFile } from "node:fs/promises";
import { verifyEvidence } from "../server/evidence.mjs";
import { hash } from "../server/coingecko.mjs";
import { terms as normalizeTerms } from "../lib/protocol.mjs";
import { chain } from "../server/chain.mjs";
const path = process.argv[2];
if (!path)
  throw Error(
    "Usage: node scripts/verify-evidence.mjs path/to/download.json [--chain]",
  );
const data = JSON.parse(await readFile(path, "utf8"));
const evidence = data.evidence || data;
const digest = data.hash || hash(JSON.stringify(evidence));
const result = verifyEvidence(evidence, digest);
let matchedOnChain = false;
if (process.argv.includes("--chain")) {
  const { program } = await chain();
  if (program.programId.toBase58() !== evidence.programId)
    throw Error("Program mismatch");
  const p = await program.account.prediction.fetch(evidence.prediction);
  if (
    p.owner.toBase58() !== evidence.owner ||
    p.nonce.toString() !== evidence.nonce ||
    Buffer.from(p.commitment).toString("hex") !== evidence.commitment
  )
    throw Error("On-chain prediction identity differs");
  const onchainTerms = normalizeTerms({
    asset: p.terms.asset,
    operator: p.terms.operator === 0 ? "gte" : "lte",
    targetMicros: p.terms.targetMicros.toNumber(),
    deadlineMs: p.deadlineMs.toNumber(),
    revealByMs: p.revealByMs.toNumber(),
  });
  if (
    JSON.stringify(onchainTerms) !==
    JSON.stringify(normalizeTerms(evidence.terms))
  )
    throw Error("On-chain prediction terms differ");
  if (Buffer.from(p.evidenceHash).toString("hex") !== digest)
    throw Error("On-chain evidence hash differs");
  const status = [
    "sealed",
    "open",
    "correct",
    "incorrect",
    "expired",
    "insufficient_data",
  ][p.state];
  if (
    status !== result.status ||
    p.observedMs.toNumber() !== (result.timestamp || 0) ||
    p.priceMicros.toNumber() !== (result.priceMicros || 0)
  )
    throw Error("On-chain outcome differs");
  matchedOnChain = true;
}
console.log(
  JSON.stringify(
    { verified: true, evidenceHash: digest, result, matchedOnChain },
    null,
    2,
  ),
);
