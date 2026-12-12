import { spawnSync } from "node:child_process";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
// cargo-build-sbf must support --arch v3. The old Solana 2.1 binary cannot.
const build = spawnSync(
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
  { stdio: "inherit" },
);
if (build.status !== 0) process.exit(build.status || 1);
const cli = process.env.ECHO_ANCHOR_CLI || "anchor";
const idl = spawnSync(cli, ["idl", "build", "-o", "lib/idl.json"], {
  stdio: "inherit",
});
if (idl.status !== 0) process.exit(idl.status || 1);
const binary = await readFile("target/deploy/echo_registry.so");
const version = binary.readUInt32LE(48);
if (version !== 3) throw Error("Build did not produce sBPFv3");
const meta = {
  kind: "local-build",
  sbpfVersion: version,
  sha256: createHash("sha256").update(binary).digest("hex"),
  bytes: binary.length,
  anchorLang: "0.31.3",
  platformTools: "1.58",
  builtAt: new Date().toISOString(),
};
await mkdir("docs/verification", { recursive: true });
await writeFile(
  "docs/verification/build.json",
  JSON.stringify(meta, null, 2) + "\n",
);
console.log(JSON.stringify(meta, null, 2));
