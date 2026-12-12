import test from "node:test";
import assert from "node:assert/strict";
import {
  canonical,
  commitmentV2,
  observe,
  usdMicros,
  reputation,
  terms,
  WINDOW_MS,
} from "../lib/protocol.mjs";
const p = {
  asset: "solana",
  operator: "gte",
  targetMicros: 250000000,
  deadlineMs: 10000000,
  revealByMs: 9000000,
};
const domain = {
  programId: "11111111111111111111111111111111",
  owner: "11111111111111111111111111111111",
  nonce: "18446744073709551615",
};
const salt = "ab".repeat(32);
test("v2 domain binds program, network, owner, nonce, terms, and salt", async () => {
  const hash = await commitmentV2(p, salt, domain);
  for (const field of ["programId", "network", "owner", "nonce"]) {
    const changed = {
      ...domain,
      [field]:
        field === "nonce" ? "1" : "So11111111111111111111111111111111111111112",
    };
    assert.notEqual(hash, await commitmentV2(p, salt, changed));
  }
  for (const field of ["targetMicros", "deadlineMs", "revealByMs"])
    assert.notEqual(
      hash,
      await commitmentV2({ ...p, [field]: p[field] - 1 }, salt, domain),
    );
  assert.notEqual(hash, await commitmentV2(p, "00".repeat(32), domain));
  assert.equal(hash, await commitmentV2({ ...p, ignored: true }, salt, domain));
});
test("binary layout and integer decimal parsing", () => {
  assert.equal(
    canonical(p, salt, domain).length,
    8 + 96 + 8 + 4 + 6 + 1 + 24 + 32,
  );
  assert.equal(usdMicros("0.000001"), 1);
  assert.equal(usdMicros("250.123456"), 250123456);
  for (const x of ["1e3", "0", "1.0000001", "-1", "Infinity", "9007199255"])
    assert.throws(() => usdMicros(x));
});
test("v2 waits for full window and preserves deadline observation", () => {
  assert.equal(
    observe(p, [[p.deadlineMs, 250]], p.deadlineMs).status,
    "pending",
  );
  assert.equal(
    observe(
      p,
      [
        [p.deadlineMs - 1, 300],
        [p.deadlineMs, 200],
      ],
      p.deadlineMs + WINDOW_MS,
    ).status,
    "incorrect",
  );
});
test("missing, corrupt and conflicting first observations never become losses", () => {
  const now = p.deadlineMs + WINDOW_MS;
  assert.equal(observe(p, [], now).status, "insufficient_data");
  assert.equal(
    observe(
      p,
      [
        [p.deadlineMs, 0],
        [p.deadlineMs + 1, 200],
      ],
      now,
    ).status,
    "insufficient_data",
  );
  assert.equal(
    observe(
      p,
      [
        [p.deadlineMs, 250],
        [p.deadlineMs, 251],
      ],
      now,
    ).status,
    "conflicting_data",
  );
});
test("boundaries, equality, precision overflow", () => {
  const now = p.deadlineMs + WINDOW_MS;
  assert.equal(observe(p, [[now, 250]], now).status, "correct");
  assert.equal(observe(p, [[now + 1, 250]], now).status, "insufficient_data");
  assert.equal(
    observe({ ...p, operator: "lte" }, [[p.deadlineMs, 250]], now).status,
    "correct",
  );
  assert.equal(
    observe(p, [[p.deadlineMs, 1e20]], now).status,
    "insufficient_data",
  );
  assert.throws(() => terms({ ...p, revealByMs: p.deadlineMs + 1 }));
});
test("passport separates unrevealed expiry and missing data from accuracy", () => {
  const [r] = reputation(
    ["correct", "incorrect", "expired", "insufficient_data", "sealed"].map(
      (status) => ({ owner: "a", status }),
    ),
  );
  assert.equal(r.accuracy, 0.5);
  assert.equal(r.expired, 1);
  assert.equal(r.insufficient, 1);
  assert.equal(r.total, 5);
  assert.equal(r.pending, 1);
});
test("unsupported versions and unsafe nonce representations are rejected", () => {
  assert.throws(() => terms({ ...p, version: 1 }));
  for (const nonce of [
    "",
    -1,
    Number.MAX_SAFE_INTEGER + 1,
    "18446744073709551616",
    "1e2",
  ])
    assert.throws(() => canonical(p, salt, { ...domain, nonce }));
});
