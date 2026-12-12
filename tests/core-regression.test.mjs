import test from "node:test";
import assert from "node:assert/strict";
import { normalize, resolve } from "../core.mjs";
const p = {
  asset: "solana",
  operator: "gte",
  targetMicros: 250000000,
  deadlineMs: 10000000,
};
test("deadline observation does not count an earlier target hit", () =>
  assert.equal(
    resolve(
      p,
      [
        [p.deadlineMs - 1, 300],
        [p.deadlineMs, 200],
      ],
      p.deadlineMs + 3600000,
    ).status,
    "incorrect",
  ));
test("window includes its last millisecond, excludes later samples", () => {
  assert.equal(
    resolve(p, [[p.deadlineMs + 3600000, 250]], p.deadlineMs + 3600000).status,
    "correct",
  );
  assert.equal(
    resolve(p, [[p.deadlineMs + 3600001, 250]], p.deadlineMs + 3600001).status,
    "insufficient_data",
  );
});
test("future samples cannot resolve early", () =>
  assert.equal(
    resolve(p, [[p.deadlineMs + 1000, 250]], p.deadlineMs).status,
    "pending",
  ));
test("v1 schema stays versioned", () => assert.equal(normalize(p).version, 1));
