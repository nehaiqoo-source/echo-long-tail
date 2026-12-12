import { mainnet } from "../lib/cluster.mjs";
import { readFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";
export async function resolverWallet() {
  if (mainnet && !process.env.ECHO_MAINNET_RESOLVER_KEYPAIR)
    throw Error("Missing Mainnet resolver");
  const bytes = JSON.parse(
    !mainnet && process.env.ECHO_DEVNET_SIGNER
      ? process.env.ECHO_DEVNET_SIGNER
      : await readFile(
          /*turbopackIgnore: true*/ mainnet
            ? process.env.ECHO_MAINNET_RESOLVER_KEYPAIR
            : process.env.ECHO_RESOLVER_KEYPAIR || ".echo/resolver.json",
          "utf8",
        ),
  );
  const key = Keypair.fromSecretKey(Uint8Array.from(bytes));
  return {
    publicKey: key.publicKey,
    payer: key,
    signTransaction: async (tx) => {
      tx.partialSign(key);
      return tx;
    },
    signAllTransactions: async (txs) => {
      for (const tx of txs) tx.partialSign(key);
      return txs;
    },
  };
}
