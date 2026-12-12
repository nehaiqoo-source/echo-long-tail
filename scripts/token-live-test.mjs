import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
// Real application and provider catalogue. This script sends no transactions.
const origin = process.env.ECHO_TEST_ORIGIN || "http://localhost:3000";
const browser = await chromium.launch();
const checks = [],
  responses = [];
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.goto(origin);
  for (const [text, id] of [
    ["$BTC will go up", "bitcoin"],
    ["$ETH will go up", "ethereum"],
    ["$SOL will go up", "solana"],
    ["$BONK will go up", "bonk"],
    ["btc will go up", "bitcoin"],
    ["Ethereum will go up", "ethereum"],
  ]) {
    const response = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/detect-token") &&
        r.request().postDataJSON()?.text === text,
    );
    await page.locator("#natural").fill(text);
    const result = await response;
    assert.equal(result.status(), 200);
    const data = await result.json();
    assert.equal(data.asset, id);
    assert.equal(data.total, 1);
    await page.waitForFunction(
      (expected) => document.querySelector("#asset").value === expected,
      id,
    );
    assert.equal(await page.locator("#detected-token").count(), 0);
    responses.push({ text, response: data });
    const name = `${text}: auto-filled ${id}, no duplicate-symbol dropdown`;
    checks.push({ name, passed: true });
    console.log("PASS", name);
    if (id === "bitcoin" && text.startsWith("$")) {
      await page.locator("#create").scrollIntoViewIfNeeded();
      await page.screenshot({ path: ".echo/btc-auto-filled.png" });
    }
  }
  await writeFile(
    "docs/verification/live-common-tickers.json",
    JSON.stringify(
      {
        kind: "live-provider-browser-regression",
        runAt: new Date().toISOString(),
        origin,
        liveCoinGeckoCatalogue: true,
        catalogueCacheAllowed: true,
        liveTransactions: false,
        checks,
        responses,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
