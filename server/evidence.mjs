import { hash } from "./coingecko.mjs";
import {
  observe,
  terms,
  REGISTRY_GENESIS,
  WINDOW_MS,
} from "../lib/protocol.mjs";
export async function buildEvidence(prediction, source, now) {
  const p = terms(prediction.terms);
  const result = observe(p, source.samples, now);
  if (result.status === "conflicting_data" || result.status === "pending")
    throw Error("Source cannot produce a final outcome: " + result.status);
  const { samples, ...archive } = source;
  return {
    version: 2,
    prediction: prediction.id,
    programId: prediction.programId,
    network: REGISTRY_GENESIS,
    owner: prediction.owner,
    nonce: prediction.nonce,
    commitment: prediction.commitment,
    terms: p,
    source: archive,
    result,
    evaluatedAtMs: now,
  };
}
export function verifyEvidence(evidence, digest) {
  if (hash(JSON.stringify(evidence)) !== digest)
    throw Error("Evidence hash mismatch");
  if (evidence.version !== 2 || evidence.network !== REGISTRY_GENESIS)
    throw Error("Unsupported evidence domain");
  const p = terms(evidence.terms);
  const query = {
    vs_currency: "usd",
    from: String(Math.floor(p.deadlineMs / 1000)),
    to: String(Math.ceil((p.deadlineMs + WINDOW_MS) / 1000)),
    precision: "full",
  };
  if (
    evidence.source.endpoint !==
      `https://pro-api.coingecko.com/api/v3/coins/${p.asset}/market_chart/range` ||
    evidence.source.httpStatus !== 200 ||
    Object.keys(evidence.source.query || {}).length !== 4 ||
    Object.entries(query).some(([k, v]) => evidence.source.query[k] !== v)
  )
    throw Error("Source query does not match committed terms");
  if (hash(evidence.source.raw) !== evidence.source.payloadHash)
    throw Error("Source payload hash mismatch");
  const samples = JSON.parse(evidence.source.raw).prices;
  const result = observe(evidence.terms, samples, evidence.evaluatedAtMs);
  if (!["correct", "incorrect", "insufficient_data"].includes(result.status))
    throw Error("Evidence does not contain a final outcome");
  if (JSON.stringify(result) !== JSON.stringify(evidence.result))
    throw Error("Evidence result mismatch");
  return result;
}
