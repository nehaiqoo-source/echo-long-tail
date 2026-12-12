import test from "node:test";
import assert from "node:assert/strict";
import { networkInfo } from "../server/chain.mjs";
import { DEVNET_GENESIS } from "../lib/protocol.mjs";
const devnet = { getGenesisHash: async () => DEVNET_GENESIS };
const different = { getGenesisHash: async () => "synthetic-other-network" };
test("network checks accept devnet and reject another network", async () => {
  assert.equal(
    (
      await networkInfo(devnet, {
        url: "https://api.devnet.solana.com",
        allowLocal: false,
      })
    ).local,
    false,
  );
  await assert.rejects(
    networkInfo(different, {
      url: "https://some-rpc.example",
      allowLocal: false,
    }),
    /only supports/,
  );
});
test("local exception requires an enabled exact loopback host", async () => {
  assert.equal(
    (
      await networkInfo(different, {
        url: "http://127.0.0.1:8899",
        allowLocal: true,
      })
    ).local,
    true,
  );
  await assert.rejects(
    networkInfo(different, { url: "http://127.0.0.1:8899", allowLocal: false }),
  );
  await assert.rejects(
    networkInfo(different, {
      url: "https://localhost.evil.example",
      allowLocal: true,
    }),
  );
});

test("Devnet build rejects Mainnet even through a loopback proxy", async () => {
  const { MAINNET_GENESIS } = await import("../lib/protocol.mjs");
  await assert.rejects(
    networkInfo(
      { getGenesisHash: async () => MAINNET_GENESIS },
      { url: "http://localhost:8899", allowLocal: true },
    ),
  );
});
