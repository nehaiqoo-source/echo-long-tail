import test from "node:test";
import assert from "node:assert/strict";
import { Keypair, Transaction, SystemProgram } from "@solana/web3.js";
import { sendWallet } from "../lib/chain.mjs";
const key = Keypair.generate(),
  recipient = Keypair.generate();
function transaction() {
  return new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: key.publicKey,
      toPubkey: recipient.publicKey,
      lamports: 1,
    }),
  );
}
function connection(status = { err: null, confirmationStatus: "confirmed" }) {
  let sent = 0;
  return {
    getLatestBlockhash: async () => ({
      blockhash: SystemProgram.programId.toBase58(),
      lastValidBlockHeight: 100,
    }),
    sendRawTransaction: async () => {
      sent++;
      return "synthetic-signature";
    },
    getSignatureStatuses: async () => ({ value: [status] }),
    getBlockHeight: async () => 1,
    get sent() {
      return sent;
    },
  };
}
test("wallet message mutation is rejected before broadcast", async () => {
  const c = connection();
  const wallet = {
    publicKey: key.publicKey,
    signTransaction: async (tx) => {
      tx.instructions[0] = SystemProgram.transfer({
        fromPubkey: key.publicKey,
        toPubkey: recipient.publicKey,
        lamports: 2,
      });
      tx.partialSign(key);
      return tx;
    },
  };
  await assert.rejects(sendWallet(c, wallet, transaction()), /changed/);
  assert.equal(c.sent, 0);
});
test("wallet account change is rejected before broadcast", async () => {
  const c = connection();
  const wallet = {
    publicKey: key.publicKey,
    signTransaction: async (tx) => {
      tx.partialSign(key);
      wallet.publicKey = recipient.publicKey;
      return tx;
    },
  };
  await assert.rejects(sendWallet(c, wallet, transaction()), /changed/);
  assert.equal(c.sent, 0);
});
test("failed confirmation cannot appear as success", async () => {
  const c = connection({
    err: { InstructionError: [0, "InvalidArgument"] },
    confirmationStatus: "confirmed",
  });
  const wallet = {
    publicKey: key.publicKey,
    signTransaction: async (tx) => {
      tx.partialSign(key);
      return tx;
    },
  };
  await assert.rejects(
    sendWallet(c, wallet, transaction()),
    /Transaction failed/,
  );
  assert.equal(c.sent, 1);
});
test("successful mocked confirmation returns the actual submitted signature", async () => {
  const c = connection();
  const wallet = {
    publicKey: key.publicKey,
    signTransaction: async (tx) => {
      tx.partialSign(key);
      return tx;
    },
  };
  assert.equal(
    await sendWallet(c, wallet, transaction()),
    "synthetic-signature",
  );
  assert.equal(c.sent, 1);
});
