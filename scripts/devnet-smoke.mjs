import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { chain } from "../server/chain.mjs";
import { resolverWallet } from "../server/wallet.mjs";
import { creation, revelation, address, predictionRow } from "../lib/chain.mjs";
import { commitmentV2, WINDOW_MS } from "../lib/protocol.mjs";
import { resolveOne } from "../server/resolver.mjs";
const file = "docs/verification/devnet-smoke.json";
const wallet = await resolverWallet();
const { program, connection, network } = await chain(wallet);
if (network !== "devnet") throw Error("Smoke test is devnet only");
let report;
try {
  report = JSON.parse(await readFile(file, "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
if (!report) {
  const deadlineMs = Math.ceil((Date.now() + 120000) / 1000) * 1000;
  report = {
    kind: "live-devnet-smoke",
    network,
    programId: program.programId.toBase58(),
    owner: wallet.publicKey.toBase58(),
    startedAt: new Date().toISOString(),
    terms: {
      asset: "solana",
      operator: "gte",
      targetMicros: 1,
      deadlineMs,
      revealByMs: deadlineMs,
    },
    accounts: [],
  };
  await mkdir("docs/verification", { recursive: true });
  await writeFile(file, JSON.stringify(report, null, 2) + "\n");
}
async function persist() {
  await writeFile(file, JSON.stringify(report, null, 2) + "\n");
}
for (const visibility of ["public", "sealed"]) {
  let record = report.accounts.find((a) => a.visibility === visibility);
  if (!record) {
    const nonce = randomBytes(8).readBigUInt64LE().toString();
    record = {
      visibility,
      nonce,
      id: address(program.programId, wallet.publicKey, nonce).toBase58(),
      createSignature: null,
      revealSignature: null,
      resolveSignature: null,
    };
    report.accounts.push(record);
    await persist();
  }
  // The smoke salt is a test preimage in the ignored directory, never a wallet key.
  const secretFile = ".echo/smoke-salt-" + record.nonce;
  let salt;
  try {
    salt = await readFile(secretFile, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    salt = randomBytes(32).toString("hex");
    await writeFile(secretFile, salt, { mode: 0o600 });
  }
  let onchain = await connection.getAccountInfo(
    address(program.programId, wallet.publicKey, record.nonce),
  );
  if (!onchain) {
    const digest =
      visibility === "sealed"
        ? await commitmentV2(report.terms, salt, {
            programId: report.programId,
            owner: report.owner,
            nonce: record.nonce,
          })
        : null;
    record.createSignature = await program.provider.sendAndConfirm(
      await creation(program, report.owner, report.terms, record.nonce, digest),
    );
    await persist();
  }
  let p = predictionRow({
    publicKey: address(program.programId, wallet.publicKey, record.nonce),
    account: await program.account.prediction.fetch(record.id),
  });
  if (visibility === "sealed" && p.status === "sealed") {
    record.revealSignature = await program.provider.sendAndConfirm(
      await revelation(program, report.owner, report.terms, record.nonce, salt),
    );
    await persist();
    p = predictionRow({
      publicKey: address(program.programId, wallet.publicKey, record.nonce),
      account: await program.account.prediction.fetch(record.id),
    });
  }
  assert.equal(p.terms.asset, "solana");
  record.explorer =
    "https://explorer.solana.com/address/" + record.id + "?cluster=devnet";
  for (const sig of [record.createSignature, record.revealSignature].filter(
    Boolean,
  )) {
    const tx = await connection.getTransaction(sig, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    assert.ok(tx && !tx.meta.err, "Transaction must exist and succeed");
  }
  record.verifiedOnChain = true;
  await persist();
}
const readyAt = report.terms.deadlineMs + WINDOW_MS;
console.log(
  JSON.stringify(
    {
      phase: "created-and-revealed",
      accounts: report.accounts,
      resolveAfter: new Date(readyAt).toISOString(),
    },
    null,
    2,
  ),
);
if (process.argv.includes("--wait")) {
  while (Date.now() < readyAt + 5000)
    await new Promise((r) =>
      setTimeout(r, Math.min(30000, readyAt + 5000 - Date.now())),
    );
}
if (Date.now() < readyAt) {
  console.log(
    "Observation window still open. Run again after resolveAfter, or use --wait.",
  );
  process.exit(0);
}
for (const record of report.accounts) {
  const result = await resolveOne(record.id);
  if (result.signature) record.resolveSignature = result.signature;
  record.result = result;
  const a = await program.account.prediction.fetch(record.id);
  assert.ok([2, 3, 5].includes(a.state), "Prediction must be terminal");
  if (record.resolveSignature) {
    const tx = await connection.getTransaction(record.resolveSignature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    assert.ok(tx && !tx.meta.err);
  }
  await persist();
}
report.completedAt = new Date().toISOString();
report.phase = "create-reveal-resolve-verified";
await persist();
console.log(JSON.stringify(report, null, 2));
