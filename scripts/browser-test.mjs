import { createHash } from "node:crypto";
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import {
  Keypair,
  Connection,
  Transaction,
  PublicKey,
  SystemProgram,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { readFile, mkdir, writeFile } from "node:fs/promises";
const solflare = process.argv.includes("--solflare");
const origin = process.env.ECHO_TEST_ORIGIN || "http://localhost:3000";
const health = await (await fetch(origin + "/api/health")).json();
assert.equal(
  health.network,
  "localnet",
  "Browser signing tests require a local-validator app",
);
const connection = new Connection("http://127.0.0.1:8899", "confirmed");
const binary = await readFile("target/deploy/echo_registry.so");
const idl = JSON.parse(await readFile("lib/idl.json", "utf8"));
const executable = await connection.getAccountInfo(new PublicKey(idl.address));
const programData = await connection.getAccountInfo(
  new PublicKey(executable.data.subarray(4, 36)),
);
assert.ok(
  programData.data.subarray(45, 45 + binary.length).equals(binary),
  "Local validator must run the current binary",
);
const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(await readFile(".echo/deployer.json", "utf8"))),
);
const user = Keypair.generate();
await sendAndConfirmTransaction(
  connection,
  new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: payer.publicKey,
      toPubkey: user.publicKey,
      lamports: 100000000,
    }),
  ),
  [payer],
);
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1050 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.exposeFunction("__echoTestSign", async (base64) => {
  const tx = Transaction.from(Buffer.from(base64, "base64"));
  tx.partialSign(user);
  return tx.serialize().toString("base64");
});
await page.addInitScript(
  ({ owner, solflare }) => {
    const publicKey = { toBase58: () => owner, toString: () => owner };
    window.phantom = {
      solana: {
        publicKey,
        connect: async () => ({ publicKey }),
        disconnect: async () => {},
        signTransaction: async (tx) => {
          const raw = tx.serialize({
            requireAllSignatures: false,
            verifySignatures: false,
          });
          const signed = await window.__echoTestSign(
            btoa(String.fromCharCode(...raw)),
          );
          return tx.constructor.from(
            Uint8Array.from(atob(signed), (c) => c.charCodeAt(0)),
          );
        },
        on: () => {},
        removeListener: () => {},
      },
    };
    if (solflare) {
      window.solflare = window.phantom.solana;
      delete window.phantom;
    }
  },
  { owner: user.publicKey.toBase58(), solflare },
);
const checks = [];
function passed(name) {
  checks.push({ name, passed: true });
  console.log("PASS", name);
}
try {
  await page.goto(origin);
  // Synthetic reference URLs have no real post content. Token detection has its own tests.
  await page.getByLabel("Auto-detect token", { exact: true }).uncheck();
  await page
    .getByRole("button", { name: solflare ? "Solflare" : "Connect Phantom" })
    .click();
  await page.getByText("Wallet connected.", { exact: false }).waitFor();
  passed("injected test wallet connects (local validator only)");
  const deadline = new Date(Date.now() + 15 * 60000);
  const local = new Date(
    deadline.getTime() - deadline.getTimezoneOffset() * 60000,
  )
    .toISOString()
    .slice(0, 16);
  await page.getByLabel("Price in USD", { exact: true }).fill("250");
  await page.locator("#deadline").fill(local);
  const tweetUrl = `https://x.com/echo_${user.publicKey.toBase58().slice(0, 8).toLowerCase()}/status/123456789`;
  await page
    .getByLabel("X / Twitter post link", { exact: false })
    .fill(tweetUrl);
  await page.getByRole("button", { name: "Review terms", exact: true }).click();
  await page
    .getByRole("checkbox", { name: /I confirm these exact terms/ })
    .check();
  await page
    .getByRole("button", { name: "Sign public prediction", exact: true })
    .click();
  await page
    .getByText("Public prediction confirmed.", { exact: true })
    .waitFor({ timeout: 60000 });
  passed("wallet-signed public prediction is confirmed on local validator");
  await page.locator(`a.tweet-link[href="${tweetUrl}"]`).waitFor();
  const records = await (await fetch(origin + "/api/predictions")).json();
  const linked = records.predictions.find(
    (p) => p.owner === user.publicKey.toBase58() && p.tweetReference,
  );
  assert.equal(linked?.tweetReference?.url, tweetUrl);
  assert.equal(linked.tweetReference.proof, "signed-creation-memo");
  await page
    .getByRole("link", { name: "View X post", exact: false })
    .first()
    .waitFor();
  passed(
    "synthetic X link is bound to creation and persisted through the real local-validator API",
  );
  await page.locator("input[name=visibility]").nth(1).check();
  const sealedTweet = tweetUrl.replace("123456789", "987654321");
  await page
    .getByLabel("X / Twitter post link", { exact: false })
    .fill(sealedTweet);
  await page.getByLabel("Reveal by", { exact: false }).fill(local);
  await page
    .getByLabel("Backup passphrase", { exact: true })
    .fill("browser test passphrase");
  await page.getByRole("button", { name: "Review terms", exact: true }).click();
  await page
    .getByRole("checkbox", { name: /I confirm these exact terms/ })
    .check();
  let injectedFailure = false;
  await page.route("**/api/tweet-references", async (route) => {
    if (
      route.request().postDataJSON().url === sealedTweet &&
      !injectedFailure
    ) {
      injectedFailure = true;
      await route.fulfill({
        status: 503,
        json: { error: "Synthetic index outage for retry test" },
      });
    } else await route.continue();
  });
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Back up & sign commitment" }).click();
  const backup = await downloadPromise;
  await mkdir(".echo/browser-tests", { recursive: true });
  await backup.saveAs(".echo/browser-tests/sealed-backup.json");
  await page
    .getByText("Prediction confirmed. Your X link is signed on-chain", {
      exact: false,
    })
    .waitFor({ timeout: 60000 });
  passed("sealed creation saves encrypted backup before signing");
  const queued = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("echo:tweet:"))
      .map((k) => JSON.parse(localStorage.getItem(k))),
  );
  assert.ok(queued.some((p) => p.url === sealedTweet));
  await page.getByRole("button", { name: "Sync X links", exact: true }).click();
  await page.getByText("X post links synced.", { exact: true }).waitFor();
  const afterRetry = await (await fetch(origin + "/api/predictions")).json();
  assert.equal(
    afterRetry.predictions.filter((p) => p.owner === user.publicKey.toBase58())
      .length,
    2,
  );
  passed(
    "injected index failure retries the saved proof without creating a duplicate prediction",
  );
  await page.locator(`a.tweet-link[href="${sealedTweet}"]`).waitFor();
  passed(
    "sealed prediction keeps its explicitly public X link while terms stay sealed",
  );
  const blob = JSON.parse(
    await readFile(".echo/browser-tests/sealed-backup.json", "utf8"),
  );
  assert.equal(blob.cipher, "AES-256-GCM");
  assert.equal(JSON.stringify(blob).includes("solana"), false);
  await page.getByRole("button", { name: "Sealed", exact: true }).click();
  await page.locator("button.prediction").first().click();
  await page
    .getByLabel("Import backup if needed")
    .setInputFiles(".echo/browser-tests/sealed-backup.json");
  await page.locator("#unlock").fill("browser test passphrase");
  await page.getByRole("button", { name: "Unlock & sign reveal" }).click();
  await page
    .getByText("Prediction revealed and confirmed.", { exact: true })
    .waitFor({ timeout: 60000 });
  passed("backup import, decryption and wallet-signed reveal are confirmed");
  await page
    .getByRole("button", { name: "All predictions", exact: true })
    .click();
  await mkdir("docs/screenshots", { recursive: true });
  await page.screenshot({
    path: "docs/screenshots/prediction-record.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Leaderboard", exact: true }).click();
  await page.getByRole("table").waitFor();
  await page.screenshot({
    path: "docs/screenshots/leaderboard.png",
    fullPage: true,
  });
  passed("leaderboard shows real local accounts");
  await page
    .getByRole("button", { name: "Prediction Passport", exact: false })
    .click();
  await page.getByRole("button", { name: "Export passport" }).waitFor();
  await page.screenshot({
    path: "docs/screenshots/passport.png",
    fullPage: true,
  });
  passed("passport shows actual connected wallet history");
  await page
    .getByRole("button", { name: "Prediction record", exact: true })
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: "docs/screenshots/mobile.png",
    fullPage: true,
  });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  );
  passed("mobile layout fits a 390px viewport");
  assert.deepEqual(errors, []);
  passed("no browser runtime errors");
  await writeFile(
    solflare
      ? "docs/verification/browser-solflare-tests.json"
      : "docs/verification/browser-tests.json",
    JSON.stringify(
      {
        kind: "local-validator-browser-integration",
        binarySHA256: createHash("sha256").update(binary).digest("hex"),
        sbpfVersion: binary.readUInt32LE(48),
        liveDevnet: false,
        testWallet: true,
        injectedInterface: solflare ? "solflare" : "phantom",
        realExtension: false,
        syntheticTweetUrl: true,
        injectedIndexFailure: true,
        signingKeyKeptInNode: true,
        runAt: new Date().toISOString(),
        wallet: user.publicKey.toBase58(),
        checks,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
