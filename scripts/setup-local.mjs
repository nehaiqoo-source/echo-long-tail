import { createHash } from "node:crypto";
import { Keypair } from "@solana/web3.js";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
const idl = JSON.parse(await readFile("lib/idl.json", "utf8"));
const deployer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(await readFile(".echo/deployer.json", "utf8"))),
);
const binaryHash = createHash("sha256")
  .update(await readFile("target/deploy/echo_registry.so"))
  .digest("hex")
  .slice(0, 12);
const ledger = ".echo/local-" + idl.address + "-" + binaryHash;
console.log(
  "Starting local validator. Use a second terminal to run: node scripts/initialize.mjs --local",
);
console.log(
  `Then run the app with SOLANA_RPC_URL=http://127.0.0.1:8899 ECHO_ALLOW_LOCAL=1 ECHO_PROGRAM_ID=${idl.address}`,
);
const child = spawn(
  "solana-test-validator",
  [
    "--ledger",
    ledger,
    "--rpc-port",
    "8899",
    "--bind-address",
    "127.0.0.1",
    "--upgradeable-program",
    "target/deploy/echo_registry-keypair.json",
    "target/deploy/echo_registry.so",
    ".echo/deployer.json",
    "--mint",
    deployer.publicKey.toBase58(),
    "--quiet",
  ],
  { stdio: "inherit" },
);
child.on("exit", (code) => process.exit(code || 0));
