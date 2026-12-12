import { createHash } from "node:crypto";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import {
  normalizeTweetUrl,
  tweetMemo,
  MEMO_PROGRAM_ID,
} from "../lib/tweet-reference.mjs";
import { chain } from "./chain.mjs";
import { storage } from "./store.mjs";
export const referenceKey = (programId, network, id) =>
  createHash("sha256")
    .update(JSON.stringify([programId, network, id]))
    .digest("hex");
export function verifyTweetTransaction(tx, domain, url) {
  if (!tx || !tx.meta || tx.meta.err !== null)
    throw Error("The creation transaction is not confirmed or did not succeed");
  const message = tx.transaction?.message;
  if (
    !Array.isArray(message?.accountKeys) ||
    !Array.isArray(message?.instructions)
  )
    throw Error("Unsupported creation transaction format");
  const keys = message.accountKeys.map((k) => new PublicKey(k).toBase58());
  const ownerIndex = keys.indexOf(domain.owner);
  if (ownerIndex < 0 || !message.isAccountSigner(ownerIndex))
    throw Error("The prediction owner did not sign this transaction");
  const expected = tweetMemo(domain, url);
  const createDiscriminators = ["create_public", "create_sealed"].map((name) =>
    createHash("sha256")
      .update("global:" + name)
      .digest()
      .subarray(0, 8),
  );
  const created = message.instructions.some((ix) => {
    if (
      keys[ix.programIdIndex] !== domain.programId ||
      keys[ix.accounts?.[0]] !== domain.owner ||
      keys[ix.accounts?.[2]] !== domain.prediction
    )
      return false;
    const bytes = Buffer.from(bs58.decode(ix.data));
    return createDiscriminators.some((d) => bytes.subarray(0, 8).equals(d));
  });
  const memo = message.instructions.some(
    (ix) =>
      keys[ix.programIdIndex] === MEMO_PROGRAM_ID &&
      ix.accounts?.includes(ownerIndex) &&
      Buffer.from(bs58.decode(ix.data)).toString("utf8") === expected,
  );
  if (!created || !memo)
    throw Error(
      "The X link must be signed in the same transaction that created this prediction",
    );
  return true;
}
export async function saveTweetReference(
  { prediction, url, signature },
  { connect = chain, store = storage() } = {},
) {
  const canonical = normalizeTweetUrl(url);
  if (!canonical) throw Error("X post link is required");
  const id = new PublicKey(prediction).toBase58();
  if (
    typeof signature !== "string" ||
    !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature) ||
    bs58.decode(signature).length !== 64
  )
    throw Error("Invalid creation transaction signature");
  const { program, connection, genesis } = await connect();
  const account = await program.account.prediction.fetch(new PublicKey(id));
  const domain = {
    programId: program.programId.toBase58(),
    network: genesis,
    prediction: id,
    owner: account.owner.toBase58(),
  };
  const key = referenceKey(domain.programId, genesis, id);
  return store.lock("tweet-" + key, async () => {
    const existing = await store.read("tweet-references", key);
    if (existing) {
      if (existing.url !== canonical || existing.signature !== signature)
        throw Error(
          "This prediction already has a different signed X reference",
        );
      return existing;
    }
    const tx = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    verifyTweetTransaction(tx, domain, canonical);
    const reference = {
      version: 1,
      ...domain,
      url: canonical,
      signature,
      blockTime: tx.blockTime,
      proof: "signed-creation-memo",
      contentVerified: false,
      authorVerified: false,
    };
    await store.write("tweet-references", key, reference);
    return reference;
  });
}
export async function readTweetReference(
  programId,
  network,
  id,
  store = storage(),
) {
  const reference = await store.read(
    "tweet-references",
    referenceKey(programId, network, id),
  );
  if (!reference) return null;
  if (
    reference.programId !== programId ||
    reference.network !== network ||
    reference.prediction !== id ||
    normalizeTweetUrl(reference.url) !== reference.url
  )
    throw Error("Stored X reference does not match the prediction");
  return reference;
}
