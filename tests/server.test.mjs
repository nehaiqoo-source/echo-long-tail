import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CoinGecko, hash } from "../server/coingecko.mjs";
import { storage } from "../server/store.mjs";
import { parseSyntax, parseDraft } from "../lib/parser.mjs";
import { buildEvidence, verifyEvidence } from "../server/evidence.mjs";
import { sealBackup, openBackup } from "../lib/vault.mjs";
import { commitmentV2 } from "../lib/protocol.mjs";
const p = {
  asset: "solana",
  operator: "gte",
  targetMicros: 250000000,
  deadlineMs: 10000000,
  revealByMs: 9000000,
};
test("mocked Analyst request uses server header, bounded query, automatic interval, raw payload hash", async () => {
  const raw = JSON.stringify({ prices: [[p.deadlineMs, 250]] });
  const api = new CoinGecko({
    key: "synthetic-key",
    pause: async () => {},
    fetcher: async (url, options) => {
      assert.equal(url.hostname, "pro-api.coingecko.com");
      assert.equal(url.searchParams.get("from"), "10000");
      assert.equal(url.searchParams.get("to"), "13600");
      assert.equal(url.searchParams.has("interval"), false);
      assert.equal(url.searchParams.has("api_key"), false);
      assert.equal(options.headers["x-cg-pro-api-key"], "synthetic-key");
      return new Response(raw);
    },
  });
  const source = await api.history(p, p.deadlineMs + 3600000);
  assert.equal(source.payloadHash, hash(raw));
  assert.equal(JSON.stringify(source).includes("synthetic-key"), false);
  const evidence = await buildEvidence(
    {
      id: "test",
      programId: "test",
      owner: "test",
      nonce: "1",
      commitment: "test",
      terms: p,
    },
    source,
    p.deadlineMs + 3600000,
  );
  const digest = hash(JSON.stringify(evidence));
  assert.equal(verifyEvidence(evidence, digest).status, "correct");
  const changedQuery = {
    ...evidence,
    source: {
      ...evidence.source,
      query: { ...evidence.source.query, to: "1" },
    },
  };
  assert.throws(
    () => verifyEvidence(changedQuery, hash(JSON.stringify(changedQuery))),
    /query/,
  );
  const changedResult = { ...evidence, result: { status: "incorrect" } };
  assert.throws(
    () => verifyEvidence(changedResult, hash(JSON.stringify(changedResult))),
    /result/,
  );

  assert.throws(() =>
    verifyEvidence({ ...evidence, owner: "changed" }, digest),
  );
});
test("mocked transient API errors retry; auth and schema errors fail without outcomes", async () => {
  let count = 0;
  const api = new CoinGecko({
    key: "test",
    pause: async () => {},
    fetcher: async () =>
      ++count < 3
        ? new Response("", { status: 429, headers: { "retry-after": "0" } })
        : Response.json({ prices: [] }),
  });
  assert.deepEqual((await api.history(p, p.deadlineMs + 3600000)).samples, []);
  assert.equal(count, 3);
  for (const response of [
    new Response("secret", { status: 401 }),
    Response.json({ prices: [[1, "bad"]] }),
    new Response("not json"),
  ]) {
    const client = new CoinGecko({
      key: "test",
      pause: async () => {},
      fetcher: async () => response,
    });
    await assert.rejects(client.history(p, p.deadlineMs + 3600000));
  }
});
test("durable store serializes competing jobs and rejects traversal", async () => {
  const dir = await mkdtemp(join(tmpdir(), "echo-"));
  try {
    const store = storage(dir);
    await store.write("jobs", "abc", { status: "prepared" });
    assert.equal((await store.read("jobs", "abc")).status, "prepared");
    await store.lock("abc", async () => {
      await assert.rejects(
        store.lock("abc", async () => {}),
        /already running/,
      );
    });
    await assert.rejects(store.read("jobs", "../bad"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("syntax parser requires explicit UTC and preserves inclusive comparison", () => {
  const out = parseSyntax("SOL above $250 at 2026-12-15T12:00:00Z");
  assert.equal(out.asset, "solana");
  assert.equal(out.operator, "gte");
  assert.equal(out.targetMicros, 250000000);
  for (const s of [
    "SOL will moon tomorrow",
    "SOL above $250",
    "SOL above $0 at 2026-12-15T12:00:00Z",
  ])
    assert.throws(() => parseSyntax(s));
});
test("price shorthand, explicit dates and incomplete deadlines", () => {
  assert.equal(
    parseSyntax("I think $BTC will be above $120K on 25 Dec 2027 at 18:30 UTC")
      .targetMicros,
    120000000000,
  );
  assert.equal(
    parseSyntax("Ethereum below $1.25M at 2027-01-01T00:00Z").targetMicros,
    1250000000000,
  );
  assert.equal(
    parseDraft("Bitcoin above $120,000 by Christmas 2027").deadlineMs,
    null,
  );
  for (const s of [
    "BTC will cross $120K before Christmas 2027",
    "BTC above $12,00",
    "BTC above $2K or below $1K",
    "BTC above $2 on 31 Feb 2027 at 12:00 UTC",
  ])
    assert.throws(() => parseDraft(s));
});
test("sealed backups encrypt terms and salt, authenticate ciphertext, and bind the commitment", async () => {
  const record = {
    terms: p,
    salt: "ab".repeat(32),
    domain: {
      programId: "11111111111111111111111111111111",
      owner: "11111111111111111111111111111111",
      nonce: "1",
    },
  };
  record.commitment = await commitmentV2(p, record.salt, record.domain);
  const blob = await sealBackup(record, "test passphrase only");
  assert.equal(JSON.stringify(blob).includes("solana"), false);
  assert.deepEqual(await openBackup(blob, "test passphrase only"), record);
  await assert.rejects(openBackup(blob, "wrong passphrase only"));
  await assert.rejects(
    openBackup(
      { ...blob, ciphertext: "00" + blob.ciphertext.slice(2) },
      "test passphrase only",
    ),
  );
});
test("parser rejects calendar rollover and ambiguous timezone input", () => {
  for (const s of [
    "SOL above $250 at 2026-02-30T12:00:00Z",
    "SOL above $250 at 2026-12-15T24:00:00Z",
    "SOL above $250 at 2026-12-15T12:00:00+05:30",
  ])
    assert.throws(() => parseSyntax(s));
  assert.equal(
    parseSyntax("SOL above $250 at 2026-12-15T12:00Z").deadlineMs,
    Date.parse("2026-12-15T12:00:00Z"),
  );
});
