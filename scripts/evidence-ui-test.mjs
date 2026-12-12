import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
// These fixtures are intercepted only inside this browser test. They are never
// written to the live registry or served by the application.
const ids = [
  "11111111111111111111111111111111",
  "So11111111111111111111111111111111111111112",
];
const hashes = ["a".repeat(64), "b".repeat(64)];
const predictions = ids.map((id, i) => ({
  id,
  owner: ids[0],
  nonce: String(i + 1),
  status: "correct",
  commitment: "c".repeat(64),
  deadlineMs: 1800000000000,
  revealByMs: 1800000000000,
  createdMs: 1790000000000 + i,
  evidenceHash: hashes[i],
  priceMicros: 250000000,
  observedMs: 1800000000000,
  terms: {
    asset: i ? "bitcoin" : "solana",
    operator: "gte",
    targetMicros: 250000000,
    deadlineMs: 1800000000000,
    revealByMs: 1800000000000,
  },
}));
const fixture = (i) => ({
  hash: hashes[i],
  evidence: {
    prediction: ids[i],
    source: {
      retrievedAt: "synthetic response " + i,
      payloadHash: String(i).repeat(64),
      query: {},
    },
    result: { status: "correct" },
  },
});
const browser = await chromium.launch();
const page = await browser.newPage();
const checks = [];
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
    r.fulfill({ json: { predictions, leaderboard: [], passports: [] } }),
  );
  let releaseSlow;
  const slow = new Promise((r) => {
    releaseSlow = r;
  });
  await page.route("**/api/evidence/*", async (r) => {
    const i = r.request().url().endsWith(hashes[0]) ? 0 : 1;
    if (i === 0) await slow;
    try {
      await r.fulfill({ json: fixture(i) });
    } catch {
      /* A closed modal aborts its request. */
    }
  });
  await page.goto(process.env.ECHO_TEST_ORIGIN || "http://localhost:3000");
  await page.getByRole("button", { name: /solana ≥/ }).click();
  await page.getByRole("button", { name: "Close evidence" }).click();
  await page.getByRole("button", { name: /bitcoin ≥/ }).click();
  await page.getByText("synthetic response 1", { exact: true }).waitFor();
  releaseSlow();
  await page.waitForTimeout(300);
  assert.equal(
    await page.getByText("synthetic response 0", { exact: true }).count(),
    0,
  );
  checks.push({
    name: "late evidence response cannot replace the selected record",
    passed: true,
  });
  console.log("PASS late evidence response cannot replace the selected record");
  await page.getByRole("button", { name: "Close evidence" }).click();
  await page.unroute("**/api/evidence/*");
  await page.route("**/api/evidence/*", (r) => r.fulfill({ json: fixture(0) }));
  await page.getByRole("button", { name: /bitcoin ≥/ }).click();
  await page.getByRole("dialog").getByRole("alert").waitFor();
  assert.match(
    await page.getByRole("dialog").getByRole("alert").innerText(),
    /does not match/,
  );
  assert.equal(
    await page.getByRole("button", { name: "Download full evidence" }).count(),
    0,
  );
  checks.push({
    name: "mismatched evidence is rejected visibly inside the dialog",
    passed: true,
  });
  console.log("PASS mismatched evidence is rejected visibly inside the dialog");
  await page.keyboard.press("Escape");
  assert.equal(await page.getByRole("dialog").count(), 0);
  checks.push({ name: "keyboard Escape closes evidence dialog", passed: true });
  await writeFile(
    "docs/verification/evidence-ui-tests.json",
    JSON.stringify(
      {
        kind: "mocked-browser-evidence-regression",
        liveDevnet: false,
        syntheticFixtures: true,
        runAt: new Date().toISOString(),
        checks,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
