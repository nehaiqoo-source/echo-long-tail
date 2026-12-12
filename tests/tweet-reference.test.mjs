import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
  SystemProgram,
} from "@solana/web3.js";
import bs58 from "bs58";
import { normalizeTweetUrl, attachTweetMemo } from "../lib/tweet-reference.mjs";
import {
  verifyTweetTransaction,
  saveTweetReference,
  readTweetReference,
} from "../server/tweet-reference.mjs";
import { storage } from "../server/store.mjs";
import { address, configAddress } from "../lib/chain.mjs";
import { DEVNET_GENESIS } from "../lib/protocol.mjs";
const owner = Keypair.generate();
const programId = new PublicKey("J3m2HXSZyESmeSvDUkBLtEuxE6yG8ZBMZbqCRxkK9U8b");
const prediction = address(programId, owner.publicKey, "1");
const domain = {
  programId: programId.toBase58(),
  network: DEVNET_GENESIS,
  prediction: prediction.toBase58(),
  owner: owner.publicKey.toBase58(),
};
const url = "https://x.com/example/status/123456789";
function fixture({ create = true, memo = true } = {}) {
  const tx = new Transaction();
  if (create)
    tx.add(
      new TransactionInstruction({
        programId,
        keys: [
          { pubkey: owner.publicKey, isSigner: true, isWritable: true },
          {
            pubkey: configAddress(programId),
            isSigner: false,
            isWritable: false,
          },
          { pubkey: prediction, isSigner: false, isWritable: true },
          {
            pubkey: SystemProgram.programId,
            isSigner: false,
            isWritable: false,
          },
        ],
        data: createHash("sha256")
          .update("global:create_public")
          .digest()
          .subarray(0, 8),
      }),
    );
  if (memo) attachTweetMemo(tx, domain, url);
  if (!create && !memo)
    tx.add(
      SystemProgram.transfer({
        fromPubkey: owner.publicKey,
        toPubkey: Keypair.generate().publicKey,
        lamports: 1,
      }),
    );
  tx.feePayer = owner.publicKey;
  tx.recentBlockhash = SystemProgram.programId.toBase58();
  return {
    meta: { err: null },
    transaction: { message: tx.compileMessage() },
    blockTime: 1800000000,
  };
}
test("X links normalize to a public post URL without tracking parameters", () => {
  assert.equal(
    normalizeTweetUrl(
      "https://twitter.com/Example/status/123456789?s=20#fragment",
    ),
    url,
  );
  assert.equal(
    normalizeTweetUrl("https://mobile.x.com/Example/status/123456789/"),
    url,
  );
  assert.equal(
    normalizeTweetUrl("https://x.com/i/web/status/12345?x=y"),
    "https://x.com/i/web/status/12345",
  );
  assert.equal(normalizeTweetUrl(""), null);
});
test("tweet validation rejects unsafe hosts, schemes, credentials and non-post links", () => {
  for (const input of [
    "javascript:alert(1)",
    "http://x.com/example/status/123",
    "https://x.com.evil.example/example/status/123",
    "https://x.com@evil.example/example/status/123",
    "https://user:pass@x.com/example/status/123",
    "https://x.com/home",
    "https://x.com/example/status/not-a-number",
    "https://x.com/example/status/123/anything",
    "https://t.co/abc",
    "https://x.com:8080/example/status/123",
  ])
    assert.throws(() => normalizeTweetUrl(input), input);
});
test("mocked proof binds the owner, prediction, program, network and normalized URL", () => {
  assert.equal(verifyTweetTransaction(fixture(), domain, url), true);
  for (const key of ["owner", "prediction", "programId", "network"])
    assert.throws(() =>
      verifyTweetTransaction(
        fixture(),
        { ...domain, [key]: Keypair.generate().publicKey.toBase58() },
        url,
      ),
    );
  assert.throws(() =>
    verifyTweetTransaction(
      fixture(),
      domain,
      "https://x.com/example/status/999",
    ),
  );
});
test("a bare memo or unrelated successful transaction cannot add a post retrospectively", () => {
  assert.throws(
    () => verifyTweetTransaction(fixture({ create: false }), domain, url),
    /same transaction/,
  );
  assert.throws(
    () => verifyTweetTransaction(fixture({ memo: false }), domain, url),
    /same transaction/,
  );
  assert.throws(
    () =>
      verifyTweetTransaction(
        { ...fixture(), meta: { err: "failed" } },
        domain,
        url,
      ),
    /did not succeed/,
  );
  assert.throws(
    () => verifyTweetTransaction(null, domain, url),
    /not confirmed/,
  );
});
test("mocked reference indexing persists once, is idempotent, rejects replacement, and isolates networks", async () => {
  const dir = await mkdtemp(join(tmpdir(), "echo-tweets-"));
  try {
    const store = storage(dir);
    let reads = 0;
    const connect = async () => ({
      genesis: DEVNET_GENESIS,
      program: {
        programId,
        account: {
          prediction: { fetch: async () => ({ owner: owner.publicKey }) },
        },
      },
      connection: {
        getTransaction: async () => {
          reads++;
          return fixture();
        },
      },
    });
    const payload = {
      prediction: prediction.toBase58(),
      url,
      signature: bs58.encode(randomBytes(64)),
    };
    const options = { store, connect };
    const first = await saveTweetReference(payload, options);
    assert.equal(first.contentVerified, false);
    assert.equal(first.authorVerified, false);
    assert.deepEqual(await saveTweetReference(payload, options), first);
    assert.equal(reads, 1);
    assert.deepEqual(
      await readTweetReference(
        domain.programId,
        domain.network,
        domain.prediction,
        store,
      ),
      first,
    );
    assert.equal(
      await readTweetReference(
        domain.programId,
        Keypair.generate().publicKey.toBase58(),
        domain.prediction,
        store,
      ),
      null,
    );
    await assert.rejects(
      saveTweetReference(
        { ...payload, url: "https://x.com/example/status/999" },
        options,
      ),
      /different signed/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
