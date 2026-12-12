import test from "node:test";
import assert from "node:assert/strict";
import {
  coinIndex,
  detectTokens,
  createCatalog,
  readTweet,
  boundedJSON,
} from "../server/token-detection.mjs";
import { parseSyntax } from "../server/parser.mjs";
const coins = [
  { id: "bitcoin", name: "Bitcoin", symbol: "btc" },
  { id: "ethereum", name: "Ethereum", symbol: "eth" },
  { id: "solana", name: "Solana", symbol: "sol" },
  { id: "bitcoin-cash", name: "Bitcoin Cash", symbol: "bch" },
  { id: "bonk", name: "Bonk", symbol: "bonk" },
  { id: "bonk-clone", name: "Other Bonk", symbol: "bonk" },
  { id: "arbitrum", name: "Arbitrum", symbol: "arb" },
  { id: "near", name: "NEAR Protocol", symbol: "near" },
  { id: "price", name: "Price", symbol: "price" },
];
const index = coinIndex(coins);
test("common tickers select the canonical asset even when other coins reuse their symbol", () => {
  const duplicates = coinIndex([
    ...coins,
    { id: "btc-clone", name: "Other BTC", symbol: "btc" },
    { id: "eth-clone", name: "Other ETH", symbol: "eth" },
    { id: "sol-clone", name: "Other SOL", symbol: "sol" },
  ]);
  for (const [ticker, id] of [
    ["BTC", "bitcoin"],
    ["ETH", "ethereum"],
    ["SOL", "solana"],
    ["BONK", "bonk"],
  ]) {
    for (const text of [`$${ticker} will go up`, `${ticker} above $100`]) {
      const result = detectTokens(text, duplicates);
      assert.equal(result.asset, id);
      assert.equal(result.total, 1);
    }
  }
  assert.equal(
    detectTokens("btc will go above $100000", duplicates).asset,
    "bitcoin",
  );
  assert.equal(detectTokens("$BTC and $ETH", duplicates).asset, null);
});
test("a missing canonical asset never silently falls back to a copycat", () => {
  const clone = coinIndex([
    { id: "btc-clone", name: "Other BTC", symbol: "btc" },
  ]);
  assert.equal(detectTokens("$BTC", clone).asset, null);
});
test("mocked catalog detects cashtags, uppercase tickers and sentence names without price or URL guesses", () => {
  assert.equal(
    detectTokens("I think $BTC will hit $100000", index).asset,
    "bitcoin",
  );
  assert.equal(
    detectTokens("Ethereum will go above $5000", index).asset,
    "ethereum",
  );
  assert.equal(detectTokens("SOL above $250", index).asset, "solana");
  assert.equal(
    detectTokens(
      "The price is $250 https://example.com/bitcoin @ethereum",
      index,
    ).asset,
    null,
  );
  assert.equal(detectTokens("arbitrum is going up", index).asset, "arbitrum");
  assert.equal(detectTokens("We are near the target", index).asset, null);
  assert.equal(detectTokens("NEAR is going up", index).asset, "near");
});
test("unmapped duplicate symbols, multiple tokens and unknown cashtags never auto-select a token", () => {
  const ambiguous = coinIndex([
    { id: "first-dup", name: "First", symbol: "dup" },
    { id: "second-dup", name: "Second", symbol: "dup" },
  ]);
  const r = detectTokens("$DUP will go up", ambiguous);
  assert.equal(r.asset, null);
  assert.equal(r.total, 2);
  assert.equal(detectTokens("Bitcoin and Ethereum", index).asset, null);
  assert.equal(detectTokens("$BTC and $UNKNOWN", index).asset, null);
  assert.deepEqual(detectTokens("$UNKNOWN", index).unknown, ["$UNKNOWN"]);
  assert.equal(
    detectTokens("$ARB looks good compared with Ethereum", index).asset,
    "arbitrum",
  );
});
test("longer token names take precedence and bounded detection rejects invalid input", () => {
  assert.equal(
    detectTokens("Bitcoin Cash will go up", index).asset,
    "bitcoin-cash",
  );
  assert.equal(detectTokens("Solanas are nice", index).asset, null);
  assert.equal(detectTokens("$BTC_unknown", index).asset, null);
  assert.throws(() => detectTokens("x".repeat(10001), index));
  assert.throws(() => detectTokens({}, index));
  assert.throws(() => coinIndex([]));
});
test("cashtag syntax preserves explicit UTC terms and requires no AI", () => {
  const p = parseSyntax("$BTC above $100000 at 2026-12-15T12:00:00Z");
  assert.equal(p.asset, "bitcoin");
  assert.equal(p.targetMicros, 100000000000);
});
test("mocked live-catalog adapter single-flights, caches and authenticates only to CoinGecko", async () => {
  let calls = 0,
    now = 1000;
  const get = createCatalog({
    key: "mock-key",
    now: () => now,
    fetcher: async (url, options) => {
      calls++;
      assert.equal(new URL(url).hostname, "pro-api.coingecko.com");
      assert.equal(options.headers["x-cg-pro-api-key"], "mock-key");
      assert.equal(options.redirect, "error");
      return Response.json(coins);
    },
  });
  const [a, b] = await Promise.all([get(), get()]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  await get();
  assert.equal(calls, 1);
  now += 3600001;
  await get();
  assert.equal(calls, 2);
});
test("catalog failures use a cooldown without fabricating a fallback list", async () => {
  let calls = 0,
    now = 1000;
  const get = createCatalog({
    key: "",
    now: () => now,
    fetcher: async () => {
      calls++;
      return new Response("", { status: 429 });
    },
  });
  await assert.rejects(get(), /unavailable/);
  await assert.rejects(get(), /unavailable/);
  assert.equal(calls, 1);
  now += 30001;
  await assert.rejects(get());
  assert.equal(calls, 2);
});
test("mocked X adapter reads only plain post text and sends requests only to the fixed provider", async () => {
  const r = await readTweet("https://twitter.com/test/status/123?s=20", {
    fetcher: async (url, options) => {
      assert.equal(url.origin, "https://publish.x.com");
      assert.equal(
        url.searchParams.get("url"),
        "https://x.com/test/status/123",
      );
      assert.equal(options.redirect, "error");
      return Response.json({
        html: '<blockquote><p>$BTC &amp; Ethereum<br>target &lt;5000 <a href="https://x.com">#crypto</a></p>Author $SOL</blockquote><script>bad()</script>',
      });
    },
  });
  assert.equal(r.text, "$BTC & Ethereum\ntarget <5000 #crypto");
  assert.ok(!r.text.includes("$SOL"));
});
test("X failures request pasted text; unsafe URLs never reach fetch", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls++;
    return new Response("", { status: 404 });
  };
  await assert.rejects(
    readTweet("https://127.0.0.1/test/status/123", { fetcher }),
  );
  assert.equal(calls, 0);
  await assert.rejects(
    readTweet("https://x.com/test/status/123", { fetcher }),
    /Paste its text/,
  );
  await assert.rejects(
    readTweet("https://x.com/test/status/123", {
      fetcher: async () => Response.json({ html: "<script>bad()</script>" }),
    }),
    /readable post text/,
  );
});
test("upstream body limits apply while streaming, before parsing", async () => {
  await assert.rejects(
    boundedJSON(new Response("x".repeat(100)), 50),
    /size limit/,
  );
});
