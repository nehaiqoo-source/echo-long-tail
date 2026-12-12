import test from "node:test";
import assert from "node:assert/strict";
import { due } from "../server/sweep.mjs";
import { WINDOW_MS } from "../lib/protocol.mjs";
test("hosted checks wait for the full hour and respect the inclusive reveal cutoff", () => {
  process.env.ECHO_DEVNET_SIGNER = "test";
  process.env.BLOB_READ_WRITE_TOKEN = "test";
  const p = { status: "open", deadlineMs: 1000 };
  const s = { status: "sealed", revealByMs: 1000 + WINDOW_MS };
  const data = {
    network: "devnet",
    predictions: [p, s, { ...p, status: "correct" }],
  };
  assert.deepEqual(due(data, s.revealByMs - 1), []);
  assert.deepEqual(due(data, s.revealByMs), [p]);
  assert.deepEqual(due(data, s.revealByMs + 1), [p, s]);
  assert.deepEqual(due({ ...data, network: "mainnet" }, Infinity), []);
  delete process.env.ECHO_DEVNET_SIGNER;
  assert.deepEqual(due(data, Infinity), []);
});
