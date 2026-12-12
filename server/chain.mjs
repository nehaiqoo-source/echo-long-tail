import { Connection, PublicKey, SystemProgram } from "@solana/web3.js";
import { readFile } from "node:fs/promises";
import { registry, predictionRow, configAddress } from "../lib/chain.mjs";
import { mainnet } from "../lib/cluster.mjs";
import { REGISTRY_GENESIS, MAINNET_GENESIS } from "../lib/protocol.mjs";
export const rpc = () =>
  mainnet
    ? process.env.ECHO_MAINNET_RPC || "https://api.mainnet-beta.solana.com"
    : process.env.SOLANA_RPC_URL || "https://api.devnet.solana.com";
export async function networkInfo(
  connection = new Connection(rpc(), "confirmed"),
  { url = rpc(), allowLocal = process.env.ECHO_ALLOW_LOCAL === "1" } = {},
) {
  const genesis = await connection.getGenesisHash();
  const local =
    !mainnet &&
    genesis !== MAINNET_GENESIS &&
    allowLocal &&
    ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  if (genesis !== REGISTRY_GENESIS && !local)
    throw Error("Echo only supports the network selected at build time");
  return { genesis, local };
}
let networkCache;
export async function checkProxyNetwork() {
  const key = rpc() + "|" + process.env.ECHO_ALLOW_LOCAL;
  if (
    !networkCache ||
    networkCache.key !== key ||
    networkCache.expires < Date.now()
  ) {
    const result = await networkInfo();
    networkCache = { key, expires: Date.now() + 60000, result };
  }
  return networkCache.result;
}
export async function chain(wallet) {
  const id = mainnet
    ? process.env.ECHO_MAINNET_PROGRAM_ID
    : process.env.ECHO_PROGRAM_ID;
  if (mainnet && !id) throw Error("Mainnet registry not configured");
  if (!id) throw Error("Deploy the registry and configure ECHO_PROGRAM_ID");
  const connection = new Connection(rpc(), "confirmed");
  const { genesis, local } = await networkInfo(connection);
  const idl = JSON.parse(
    await readFile(new URL("../lib/idl.json", import.meta.url), "utf8"),
  );
  if (idl.address !== id)
    throw Error("Program ID does not match the checked-in IDL");
  const info = await connection.getAccountInfo(new PublicKey(id));
  if (!info?.executable)
    throw Error("Registry is not deployed on the selected network");
  const readonly = {
    publicKey: SystemProgram.programId,
    signTransaction: async () => {
      throw Error("Read-only wallet");
    },
    signAllTransactions: async () => {
      throw Error("Read-only wallet");
    },
  };
  return {
    connection,
    program: registry(idl, connection, wallet || readonly),
    network: local ? "localnet" : mainnet ? "mainnet" : "devnet",
    genesis,
  };
}
export async function rows() {
  const { program, network, genesis } = await chain();
  const predictions = (await program.account.prediction.all())
    .map(predictionRow)
    .sort((a, b) => b.createdMs - a.createdMs || a.id.localeCompare(b.id));
  const { readTweetReference } = await import("./tweet-reference.mjs");
  const withReferences = await Promise.all(
    predictions.map(async (p) => ({
      ...p,
      tweetReference: await readTweetReference(
        program.programId.toBase58(),
        genesis,
        p.id,
      ),
    })),
  );
  return {
    predictions: withReferences,
    network,
    programId: program.programId.toBase58(),
  };
}
export async function health() {
  const { program, network, genesis } = await chain();
  const config = await program.account.config.fetch(
    configAddress(program.programId),
  );
  return {
    configured: true,
    network,
    genesis,
    programId: program.programId.toBase58(),
    resolver: config.resolver.toBase58(),
    coingeckoConfigured: Boolean(process.env.COINGECKO_API_KEY),
  };
}
