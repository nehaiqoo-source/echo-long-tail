import { Keypair } from "@solana/web3.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
await mkdir(".echo", { recursive: true, mode: 0o700 });
await mkdir("target/deploy", { recursive: true });
async function key(path) {
  try {
    return Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(await readFile(path, "utf8"))),
    );
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    const k = Keypair.generate();
    await writeFile(path, JSON.stringify(Array.from(k.secretKey)), {
      mode: 0o600,
      flag: "wx",
    });
    return k;
  }
}
await key(".echo/deploy-buffer.json");
await key(".echo/deployer.json");
await key(".echo/resolver.json");
const program = await key("target/deploy/echo_registry-keypair.json");
const id = program.publicKey.toBase58();
for (const path of ["programs/echo_registry/src/lib.rs", "Anchor.toml"]) {
  let s = await readFile(path, "utf8");
  s = path.endsWith("lib.rs")
    ? s.replace(
        /declare_id!\("[1-9A-HJ-NP-Za-km-z]+"\)/,
        `declare_id!("${id}")`,
      )
    : s.replace(
        /echo_registry = "[1-9A-HJ-NP-Za-km-z]+"/g,
        `echo_registry = "${id}"`,
      );
  await writeFile(path, s);
}
console.log("Prepared devnet-only keys and program address:", id);
