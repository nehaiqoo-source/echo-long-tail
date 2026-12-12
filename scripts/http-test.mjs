import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
const origin = process.env.ECHO_TEST_ORIGIN || "http://localhost:3000";
const checks = [];
async function check(name, path, options, expected) {
  const response = await fetch(origin + path, options);
  assert.equal(response.status, expected, name);
  checks.push({ name, passed: true });
  console.log("PASS", name);
  return response;
}
const request = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});
await check(
  "RPC rejects mismatched browser origin",
  "/api/rpc",
  {
    ...request({ jsonrpc: "2.0", id: 1, method: "getGenesisHash" }),
    headers: {
      "Content-Type": "application/json",
      Origin: "https://untrusted.example",
    },
  },
  403,
);
await check(
  "parser rejects mismatched browser origin",
  "/api/parse",
  {
    ...request({ text: "test" }),
    headers: {
      "Content-Type": "application/json",
      Origin: "https://untrusted.example",
    },
  },
  403,
);
await check(
  "RPC method allowlist rejects privileged calls",
  "/api/rpc",
  request({ jsonrpc: "2.0", id: 1, method: "requestAirdrop", params: [] }),
  400,
);
await check(
  "RPC batches are rejected",
  "/api/rpc",
  request([{ jsonrpc: "2.0", id: 1, method: "getGenesisHash" }]),
  400,
);
await check(
  "RPC body limit applies before forwarding",
  "/api/rpc",
  request({
    jsonrpc: "2.0",
    id: 1,
    method: "getGenesisHash",
    padding: "x".repeat(20000),
  }),
  413,
);
await check(
  "evidence requires a SHA-256 identifier",
  "/api/evidence/not-a-hash",
  {},
  400,
);
await check(
  "unavailable evidence is an explicit 404",
  "/api/evidence/" + "0".repeat(64),
  {},
  404,
);
await check(
  "unsupported prose requires clarification",
  "/api/parse",
  request({ text: "SOL will moon soon" }),
  400,
);
const parser = await check(
  "supported syntax is labeled honestly",
  "/api/parse",
  request({ text: "SOL above $250 at 2026-12-15T12:00:00Z" }),
  200,
);
assert.equal((await parser.json()).parser, "supported-syntax");
const allowed = await check(
  "allowed RPC is guarded by the devnet network check",
  "/api/rpc",
  request({ jsonrpc: "2.0", id: 1, method: "getGenesisHash" }),
  200,
);
assert.equal(
  (await allowed.json()).result,
  "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG",
);
await check(
  "X reference endpoint rejects cross-origin writes",
  "/api/tweet-references",
  {
    ...request({}),
    headers: {
      "Content-Type": "application/json",
      Origin: "https://untrusted.example",
    },
  },
  403,
);
await check(
  "X reference endpoint rejects off-site links",
  "/api/tweet-references",
  request({
    prediction: "11111111111111111111111111111111",
    url: "https://evil.example/post",
    signature: "bad",
  }),
  400,
);
await check(
  "X reference endpoint rejects unsigned claims",
  "/api/tweet-references",
  request({
    prediction: "11111111111111111111111111111111",
    url: "https://x.com/example/status/123",
    signature: "bad",
  }),
  400,
);
const response = await fetch(origin);
await check(
  "token lookup rejects cross-origin requests",
  "/api/detect-token",
  {
    ...request({ text: "$BTC" }),
    headers: {
      "Content-Type": "application/json",
      Origin: "https://untrusted.example",
    },
  },
  403,
);
await check(
  "token lookup rejects oversized bodies before any provider request",
  "/api/detect-token",
  request({ text: "x".repeat(16000) }),
  413,
);
await check(
  "token lookup rejects an empty sentence",
  "/api/detect-token",
  request({ text: "" }),
  400,
);
await check(
  "token lookup rejects off-site post URLs",
  "/api/detect-token",
  request({ tweetUrl: "https://127.0.0.1/internal" }),
  400,
);
assert.equal(response.headers.get("x-frame-options"), "DENY");
assert.equal(response.headers.get("x-content-type-options"), "nosniff");
checks.push({ name: "security headers are served", passed: true });
await writeFile(
  "docs/verification/http-tests.json",
  JSON.stringify(
    {
      kind: "local-http-integration",
      origin,
      liveDevnetTransactions: false,
      liveDevnetRpcRead: true,
      runAt: new Date().toISOString(),
      checks,
    },
    null,
    2,
  ) + "\n",
);
