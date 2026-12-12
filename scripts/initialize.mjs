import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { registry, configAddress } from "../lib/chain.mjs";
import { mainnet } from "../lib/cluster.mjs";
import { REGISTRY_GENESIS } from "../lib/protocol.mjs";
const idl = JSON.parse(await readFile("lib/idl.json", "utf8"));
const local = process.argv.includes("--local");
if (
  mainnet &&
  (local ||
    !process.argv.includes("--mainnet") ||
    process.env.ECHO_MAINNET_PROGRAM_ID !== idl.address)
)
  throw Error("Explicit Mainnet program configuration required");
if (!mainnet && process.argv.includes("--mainnet"))
  throw Error("Use the Mainnet build");
const url = mainnet
  ? process.env.ECHO_MAINNET_RPC || "https://api.mainnet-beta.solana.com"
  : local
    ? "http://127.0.0.1:8899"
    : "https://api.devnet.solana.com";
const connection = new Connection(url, "confirmed");
const genesis = await connection.getGenesisHash();
if (!local && genesis !== REGISTRY_GENESIS) throw Error("Unexpected cluster");
const key = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(
      await readFile(
        mainnet
          ? process.env.ECHO_MAINNET_AUTHORITY_KEYPAIR
          : ".echo/deployer.json",
        "utf8",
      ),
    ),
  ),
);
const resolver = Keypair.fromSecretKey(
  Uint8Array.from(
    JSON.parse(
      await readFile(
        mainnet
          ? process.env.ECHO_MAINNET_RESOLVER_KEYPAIR
          : ".echo/resolver.json",
        "utf8",
      ),
    ),
  ),
);
const wallet = {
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
const program = registry(idl, connection, wallet);
const config = configAddress(program.programId);
let signature = null;
if (!(await connection.getAccountInfo(config))) {
  const [programData] = PublicKey.findProgramAddressSync(
    [program.programId.toBuffer()],
    new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111"),
  );
  signature = await program.methods
    .initialize(resolver.publicKey)
    .accountsStrict({
      authority: key.publicKey,
      config,
      program: program.programId,
      programData,
      systemProgram: SystemProgram.programId,
    })
    .rpc();
}
const state = await program.account.config.fetch(config);
if (!state.resolver.equals(resolver.publicKey))
  throw Error("Registry resolver differs from local resolver");
if (!mainnet && (await connection.getBalance(resolver.publicKey)) < 10000000) {
  const tx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: key.publicKey,
      toPubkey: resolver.publicKey,
      lamports: 20000000,
    }),
  );
  await program.provider.sendAndConfirm(tx);
}
if (!local && !mainnet) {
  const wallets = JSON.parse(
    await readFile("lib/verification-wallets.json", "utf8"),
  );
  if (!wallets.includes(resolver.publicKey.toBase58())) {
    wallets.push(resolver.publicKey.toBase58());
    await writeFile(
      "lib/verification-wallets.json",
      JSON.stringify(wallets, null, 2) + "\n",
    );
  }
  const env = await readFile(".env.local", "utf8");
  await writeFile(
    ".env.local",
    env.replace(/^ECHO_PROGRAM_ID=.*$/m, "ECHO_PROGRAM_ID=" + idl.address),
    { mode: 0o600 },
  );
}
const result = {
  kind: mainnet
    ? "live-mainnet-initialization"
    : local
      ? "local-validator-initialization"
      : "live-devnet-initialization",
  network: mainnet ? "mainnet" : local ? "localnet" : "devnet",
  genesis,
  programId: idl.address,
  config: config.toBase58(),
  authority: key.publicKey.toBase58(),
  resolver: resolver.publicKey.toBase58(),
  signature,
  verifiedAt: new Date().toISOString(),
};
await mkdir("docs/verification", { recursive: true });
await writeFile(
  `docs/verification/${mainnet ? "mainnet" : local ? "local" : "devnet"}-initialization.json`,
  JSON.stringify(result, null, 2) + "\n",
);
console.log(JSON.stringify(result, null, 2));
