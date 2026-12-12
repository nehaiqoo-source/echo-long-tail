import { Connection, PublicKey } from "@solana/web3.js";
import { readFile, writeFile } from "node:fs/promises";
import { hash } from "../server/coingecko.mjs";
const binary = await readFile("target/deploy/echo_registry.so");
const idl = JSON.parse(await readFile("lib/idl.json", "utf8"));
const c = new Connection("https://api.devnet.solana.com", "confirmed");
const id = new PublicKey(idl.address);
const a = await c.getAccountInfo(id);
if (!a?.executable) throw Error("Program is not executable");
const programData = new PublicKey(a.data.subarray(4, 36));
const d = await c.getAccountInfo(programData);
const deployed = d.data.subarray(45, 45 + binary.length);
if (!deployed.equals(binary))
  throw Error("Deployed bytes differ from local build");
const signature = process.argv[2];
let transactionVersion = null;
if (signature) {
  const r = await fetch("https://api.devnet.solana.com", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getTransaction",
      params: [
        signature,
        {
          encoding: "json",
          commitment: "confirmed",
          maxSupportedTransactionVersion: 1,
        },
      ],
    }),
  });
  const data = await r.json();
  if (!data.result || data.result.meta.err)
    throw Error("Deployment transaction not confirmed");
  transactionVersion = data.result.version;
}
const evidence = {
  kind: "live-devnet-deployment-verification",
  programId: id.toBase58(),
  programData: programData.toBase58(),
  signature,
  transactionVersion,
  executable: a.executable,
  sha256: hash(binary),
  binaryBytes: binary.length,
  sbpfVersion: binary.readUInt32LE(48),
  deployedBytesMatch: true,
  verifiedAt: new Date().toISOString(),
  explorer:
    "https://explorer.solana.com/address/" + id.toBase58() + "?cluster=devnet",
};
await writeFile(
  "docs/verification/devnet-deployment.json",
  JSON.stringify(evidence, null, 2) + "\n",
);
console.log(JSON.stringify(evidence, null, 2));
