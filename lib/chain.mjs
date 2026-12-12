import * as anchor from "@coral-xyz/anchor";
import { PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { Buffer } from "buffer";
import { terms as validateTerms, u64 } from "./protocol.mjs";
const { AnchorProvider, Program, BN } = anchor;
export const STATES = [
  "sealed",
  "open",
  "correct",
  "incorrect",
  "expired",
  "insufficient_data",
];
export function registry(idl, connection, wallet) {
  return new Program(
    idl,
    new AnchorProvider(connection, wallet, {
      commitment: "confirmed",
      preflightCommitment: "confirmed",
    }),
  );
}
export function address(programId, owner, nonce) {
  const b = Buffer.from(u64(nonce));
  return PublicKey.findProgramAddressSync(
    [Buffer.from("prediction"), new PublicKey(owner).toBuffer(), b],
    new PublicKey(programId),
  )[0];
}
export const configAddress = (id) =>
  PublicKey.findProgramAddressSync(
    [Buffer.from("config")],
    new PublicKey(id),
  )[0];
export function rustTerms(p) {
  p = validateTerms(p);
  return {
    asset: p.asset,
    operator: p.operator === "gte" ? 0 : 1,
    targetMicros: new BN(String(p.targetMicros)),
    deadlineMs: new BN(String(p.deadlineMs)),
    revealByMs: new BN(String(p.revealByMs)),
  };
}
export function predictionRow({ publicKey, account: a }) {
  const n = (x) => x.toNumber();
  return {
    id: publicKey.toBase58(),
    version: a.version,
    owner: a.owner.toBase58(),
    nonce: a.nonce.toString(),
    resolver: a.resolver.toBase58(),
    commitment: Buffer.from(a.commitment).toString("hex"),
    createdMs: n(a.createdMs),
    deadlineMs: n(a.deadlineMs),
    revealByMs: n(a.revealByMs),
    status: STATES[a.state] || "unknown",
    terms:
      a.state === 0 || a.state === 4
        ? null
        : {
            version: 2,
            asset: a.terms.asset,
            operator: a.terms.operator === 0 ? "gte" : "lte",
            targetMicros: n(a.terms.targetMicros),
            deadlineMs: n(a.deadlineMs),
            revealByMs: n(a.revealByMs),
          },
    evidenceHash: Buffer.from(a.evidenceHash).toString("hex"),
    observedMs: n(a.observedMs),
    priceMicros: n(a.priceMicros),
    resolvedMs: n(a.resolvedMs),
  };
}
/** @param {any} program @param {string} owner @param {any} p @param {string} nonce @param {string|null} digest */
export async function creation(program, owner, p, nonce, digest = null) {
  p = validateTerms(p);
  if (
    digest !== null &&
    (typeof digest !== "string" || !/^[a-f0-9]{64}$/.test(digest))
  )
    throw Error("Commitment digest must be 32 bytes");
  const a = {
    owner: new PublicKey(owner),
    prediction: address(program.programId, owner, nonce),
    config: configAddress(program.programId),
    systemProgram: SystemProgram.programId,
  };
  return digest
    ? program.methods
        .createSealed(
          new BN(nonce),
          Array.from(Buffer.from(digest, "hex")),
          new BN(p.deadlineMs),
          new BN(p.revealByMs),
        )
        .accountsStrict(a)
        .transaction()
    : program.methods
        .createPublic(new BN(nonce), rustTerms(p))
        .accountsStrict(a)
        .transaction();
}
export async function revelation(program, owner, p, nonce, salt) {
  if (typeof salt !== "string" || !/^[a-f0-9]{64}$/.test(salt))
    throw Error("Reveal salt must be 32 bytes");
  return program.methods
    .reveal(rustTerms(p), Array.from(Buffer.from(salt, "hex")))
    .accountsStrict({
      owner: new PublicKey(owner),
      prediction: address(program.programId, owner, nonce),
    })
    .transaction();
}
export async function sendWallet(connection, wallet, tx) {
  const original = wallet.publicKey.toBase58();
  const latest = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = new PublicKey(original);
  tx.recentBlockhash = latest.blockhash;
  const message = Buffer.from(tx.serializeMessage());
  const signed = await wallet.signTransaction(tx);
  if (
    wallet.publicKey.toBase58() !== original ||
    !message.equals(Buffer.from(signed.serializeMessage()))
  )
    throw Error("Wallet changed the transaction or account");
  const signature = await connection.sendRawTransaction(signed.serialize(), {
    skipPreflight: false,
    maxRetries: 3,
  });
  for (let i = 0; i < 60; i++) {
    const { value } = await connection.getSignatureStatuses([signature], {
      searchTransactionHistory: true,
    });
    const status = value[0];
    if (status?.err)
      throw Error("Transaction failed: " + JSON.stringify(status.err));
    if (
      status &&
      (status.confirmationStatus === "confirmed" ||
        status.confirmationStatus === "finalized")
    )
      return signature;
    if (
      (await connection.getBlockHeight("confirmed")) >
      latest.lastValidBlockHeight
    )
      throw Error(
        `Transaction expired. Check signature ${signature} before retrying.`,
      );
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw Error(
    `Confirmation pending. Check signature ${signature} before retrying.`,
  );
}
export { BN, PublicKey, SystemProgram, Transaction };
