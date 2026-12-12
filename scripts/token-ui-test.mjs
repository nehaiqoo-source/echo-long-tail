import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { coinIndex, detectTokens } from "../server/token-detection.mjs";
// Browser-only synthetic provider responses. No signing, persistence, or live posts.
const index = coinIndex([
  { id: "bitcoin", name: "Bitcoin", symbol: "btc" },
  { id: "btc-clone", name: "Other BTC", symbol: "btc" },
  { id: "ethereum", name: "Ethereum", symbol: "eth" },
  { id: "arbitrum", name: "Arbitrum", symbol: "arb" },
  { id: "first-dup", name: "First", symbol: "dup" },
  { id: "second-dup", name: "Second", symbol: "dup" },
]);
const origin = process.env.ECHO_TEST_ORIGIN || "http://localhost:3000";
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 1440, height: 1000 } });
const checks = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const passed = (name) => {
  checks.push({ name, passed: true });
  console.log("PASS", name);
};
let requests = 0,
  release,
  started;
try {
  await page.route("**/api/health", (r) =>
    r.fulfill({
      json: {
        configured: true,
        network: "localnet",
        coingeckoConfigured: false,
      },
    }),
  );
  await page.route("**/api/predictions", (r) =>
    r.fulfill({ json: { predictions: [], leaderboard: [], passports: [] } }),
  );
  await page.route("**/api/detect-token", async (r) => {
    requests++;
    const body = r.request().postDataJSON();
    if (body.tweetUrl?.includes("/404"))
      return r.fulfill({
        status: 400,
        json: {
          error:
            "X could not return this public post. Paste its text into the sentence field to detect the token.",
        },
      });
    if (body.text?.includes("slow")) {
      started?.();
      await new Promise((resolve) => {
        release = resolve;
      });
    }
    const text = body.tweetUrl
      ? "Synthetic test post: $ARB above $10"
      : body.text;
    await r
      .fulfill({
        json: {
          ...detectTokens(text, index),
          text,
          source: body.tweetUrl ? "x-oembed" : "sentence",
          catalogRetrievedAt: "synthetic catalog",
        },
      })
      .catch(() => {});
  });
  await page.goto(origin);
  const asset = page.locator("#asset"),
    natural = page.locator("#natural"),
    auto = page.getByLabel("Auto-detect token", { exact: true });
  await natural.fill("I think $BTC will go above $100000");
  await page.waitForFunction(
    () => document.querySelector("#asset").value === "bitcoin",
  );
  assert.equal(await page.locator("#detected-token").count(), 0);
  passed("BTC auto-fills Bitcoin without showing a duplicate-symbol dropdown");
  await natural.fill("I think $ARB will go above $10");
  await page.waitForFunction(
    () => document.querySelector("#asset").value === "arbitrum",
  );
  passed("a unique cashtag automatically fills its actual CoinGecko ID");
  await natural.fill("$DUP above $1");
  await page.locator("#detected-token").waitFor();
  await page.getByText(/2 CoinGecko assets matched/).waitFor();
  assert.equal(await asset.inputValue(), "");
  await page.locator("#detected-token").selectOption("first-dup");
  assert.equal(await asset.inputValue(), "first-dup");
  passed("a duplicate symbol requires an explicit token choice");
  await natural.fill("Bitcoin and Ethereum will go up");
  await page.getByText(/2 CoinGecko assets matched/).waitFor();
  assert.equal(await asset.inputValue(), "");
  passed("multiple token names do not silently choose a prediction asset");
  await natural.fill("$UNKNOWN123 will go up");
  await page.getByText(/No matching token found/).waitFor();
  assert.equal(await asset.inputValue(), "");
  passed("an unknown token leaves the asset empty");
  await page.locator("#tweetUrl").fill("https://x.com/echo_test/status/123");
  await page.waitForFunction(
    () => document.querySelector("#asset").value === "arbitrum",
  );
  await page
    .locator(".tweet-excerpt")
    .getByText(/Synthetic test post/)
    .waitFor();
  passed(
    "mocked public X text drives automatic asset detection without changing the sentence",
  );
  assert.equal(await natural.inputValue(), "$UNKNOWN123 will go up");
  await page.locator("#tweetUrl").fill("https://x.com/echo_test/status/404");
  await page.getByText(/X could not return this public post/).waitFor();
  assert.equal(await asset.inputValue(), "");
  passed(
    "unavailable posts show a paste-text fallback without inventing content",
  );
  const waiting = new Promise((resolve) => {
    started = resolve;
  });
  await natural.fill("$BTC slow");
  await waiting;
  await natural.fill("Ethereum above $5000");
  await page.waitForFunction(
    () => document.querySelector("#asset").value === "ethereum",
  );
  release();
  await page.waitForTimeout(150);
  assert.equal(await asset.inputValue(), "ethereum");
  passed("a late lookup cannot overwrite a newer sentence");
  await auto.uncheck();
  const before = requests;
  await natural.fill("$BTC is a private draft");
  await page.waitForTimeout(800);
  assert.equal(requests, before);
  passed("turning detection off keeps draft text out of lookup requests");
  await auto.check();
  await natural.fill("$ARB above $10 at 2026-12-15T12:00:00Z");
  await page.waitForFunction(
    () => document.querySelector("#asset").value === "arbitrum",
  );
  await page
    .getByRole("button", { name: "Fill prediction terms", exact: true })
    .click();
  await page.getByText("Draft terms filled in.", { exact: false }).waitFor();
  assert.equal(await asset.inputValue(), "arbitrum");
  passed("structured-term parsing preserves the resolved CoinGecko ID");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await page.screenshot({
    path: ".echo/token-detection-mobile.png",
    fullPage: true,
  });
  passed("token assistance fits a 390px mobile viewport");
  assert.deepEqual(errors, []);
  passed("no browser runtime errors");
  await writeFile(
    "docs/verification/token-ui-tests.json",
    JSON.stringify(
      {
        kind: "mocked-browser-token-assistance",
        runAt: new Date().toISOString(),
        liveApiCalls: false,
        liveTransactions: false,
        syntheticTweetText: true,
        checks,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  release?.();
  await b.close();
}
