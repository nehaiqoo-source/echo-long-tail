import test from "node:test";
import assert from "node:assert/strict";
import { rustTerms, address, creation, revelation } from "../lib/chain.mjs";
import { PublicKey } from "@solana/web3.js";
const id = "11111111111111111111111111111111";
const p = {
  asset: "solana",
  operator: "gte",
  targetMicros: 1,
  deadlineMs: 1800000000000,
  revealByMs: 1800000000000,
};
const method = () => ({
  accountsStrict: () => ({ transaction: async () => null }),
});
const program = {
  programId: new PublicKey(id),
  methods: { createSealed: method, createPublic: method, reveal: method },
};
test("transaction encoder rejects unknown operators rather than silently choosing lte", () =>
  assert.throws(() => rustTerms({ ...p, operator: "unknown" }), /Invalid/));
test("PDA helper rejects empty and unsafe nonce representations", () => {
  for (const n of ["", Number.MAX_SAFE_INTEGER + 1])
    assert.throws(() => address(id, id, n));
});
test("sealed transaction encoding rejects truncated digests and reveal salts", async () => {
  await assert.rejects(creation(program, id, p, "1", "ab"), /digest/i);
  await assert.rejects(revelation(program, id, p, "1", "ab"), /salt/i);
});
