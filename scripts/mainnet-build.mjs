import { mkdir, cp, readFile, writeFile } from "node:fs/promises";
import { Keypair } from "@solana/web3.js";
import { execFileSync } from "node:child_process";
import { DEVNET_GENESIS, MAINNET_GENESIS } from "../lib/protocol.mjs";
const dir = ".echo/mainnet";
await mkdir(dir, { recursive: true, mode: 0o700 });
const keyPath = ".echo/mainnet-program-keypair.json";
try {
  await writeFile(keyPath, JSON.stringify([...Keypair.generate().secretKey]), {
    flag: "wx",
    mode: 0o600,
  });
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}
const id = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(await readFile(keyPath))),
).publicKey.toBase58();
const idl = JSON.parse(await readFile("lib/idl.json"));
if (id === idl.address) throw Error("Use a separate mainnet program key");
for (const path of [
  "docs/verification/evidence-public.json",
  "docs/verification/evidence-sealed.json",
  "Cargo.toml",
  "Cargo.lock",
  "programs/echo_registry/Cargo.toml",
  "programs/echo_registry/src",
  "app",
  "server",
  "lib",
  "next.config.mjs",
  "tsconfig.json",
  "package.json",
  "package-lock.json",
  "scripts/contract-test.mjs",
  "scripts/verify-evidence.mjs",
  "scripts/initialize.mjs",
  "scripts/resolve.mjs",
  "scripts/worker.mjs",
])
  await cp(path, dir + "/" + path, { recursive: true });
const rust = dir + "/programs/echo_registry/src/lib.rs";
const src = await readFile(rust, "utf8");
if (!src.includes(idl.address) || !src.includes(DEVNET_GENESIS))
  throw Error("Unexpected source domain");
await writeFile(
  rust,
  src.replace(idl.address, id).replace(DEVNET_GENESIS, MAINNET_GENESIS),
);
await writeFile(dir + "/lib/idl.json", JSON.stringify({ ...idl, address: id }));
await writeFile(dir + "/lib/cluster.mjs", "export const mainnet = true;\n");
console.log("Local Mainnet build only", id);
execFileSync(
  "cargo-build-sbf",
  [
    "--tools-version",
    "v1.58",
    "--arch",
    "v3",
    "--manifest-path",
    "programs/echo_registry/Cargo.toml",
    "--",
    "--locked",
  ],
  { cwd: dir, stdio: "inherit" },
);
execFileSync(process.execPath, ["scripts/contract-test.mjs"], {
  cwd: dir,
  stdio: "inherit",
});
