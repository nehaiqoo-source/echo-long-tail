import { CoinGecko, hash } from "../server/coingecko.mjs";
import { storage } from "../server/store.mjs";
import { observe } from "../lib/protocol.mjs";
const now = Date.now();
const deadlineMs = Math.floor((now - 86400000) / 3600000) * 3600000;
const terms = {
  asset: "solana",
  operator: "gte",
  targetMicros: 1,
  deadlineMs,
  revealByMs: deadlineMs,
};
try {
  const source = await new CoinGecko().history(terms, now);
  const result = observe(terms, source.samples, now);
  const digest = hash(source.raw);
  await storage().write("live-api", digest, {
    kind: "live-coingecko-api-check",
    notAnOnChainPrediction: true,
    terms,
    source,
    result,
  });
  console.log(
    JSON.stringify(
      {
        live: true,
        endpoint: source.endpoint,
        httpStatus: source.httpStatus,
        sampleCount: source.samples.length,
        payloadHash: digest,
        retrievedAt: source.retrievedAt,
        result,
        archive: `live-api/${digest}.json`,
      },
      null,
      2,
    ),
  );
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
