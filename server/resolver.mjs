import { buildEvidence, verifyEvidence } from "./evidence.mjs";
import { CoinGecko, hash } from "./coingecko.mjs";
import { storage } from "./store.mjs";
import { WINDOW_MS } from "../lib/protocol.mjs";
import { chain } from "./chain.mjs";
import { resolverWallet } from "./wallet.mjs";
import { predictionRow, BN, PublicKey } from "../lib/chain.mjs";
export async function resolveOne(
  id,
  { store = storage(), api, connect = chain, getWallet = resolverWallet } = {},
) {
  return store.lock(id, async () => {
    const wallet = await getWallet();
    const { program, connection } = await connect(wallet);
    const key = new PublicKey(id);
    const p = predictionRow({
      publicKey: key,
      account: await program.account.prediction.fetch(key),
    });
    p.programId = program.programId.toBase58();
    const existing = await store.read("jobs", id);
    if (["correct", "incorrect", "insufficient_data"].includes(p.status)) {
      const evidence = await store.read("evidence", p.evidenceHash);
      if (evidence) verifyEvidence(evidence, p.evidenceHash);
      return {
        status: p.status,
        evidenceHash: p.evidenceHash,
        alreadyResolved: true,
      };
    }
    if (p.resolver !== wallet.publicKey.toBase58())
      throw Error("Configured signer is not the prediction resolver");
    if (p.status === "expired")
      return { status: "expired", alreadyResolved: true };
    const slot = await connection.getSlot("confirmed");
    const blockTime = await connection.getBlockTime(slot);
    if (blockTime === null) throw Error("Chain clock is unavailable");
    const now = blockTime * 1000;
    if (p.status === "sealed") {
      if (now <= p.revealByMs) return { status: "pending_reveal" };
      const signature = await program.methods
        .expire()
        .accountsStrict({ prediction: key })
        .rpc();
      await store.write("jobs", id, { status: "expired", signature });
      return { status: "expired", signature };
    }
    if (now < p.deadlineMs + WINDOW_MS) return { status: "pending" };
    let evidence = existing?.evidenceHash
      ? await store.read("evidence", existing.evidenceHash)
      : null;
    if (!evidence) {
      const source = await (api || new CoinGecko()).history(p.terms, now);
      evidence = await buildEvidence(p, source, now);
      const digest = hash(JSON.stringify(evidence));
      await store.write("evidence", digest, evidence);
      await store.write("jobs", id, {
        status: "prepared",
        evidenceHash: digest,
      });
    }
    if (
      evidence.prediction !== p.id ||
      evidence.commitment !== p.commitment ||
      evidence.programId !== p.programId ||
      evidence.owner !== p.owner ||
      evidence.nonce !== p.nonce
    )
      throw Error("Stored evidence belongs to a different prediction");
    const digest = hash(JSON.stringify(evidence));
    const result = verifyEvidence(evidence, digest);
    const signature = await program.methods
      .resolve(
        Array.from(Buffer.from(digest, "hex")),
        new BN(result.timestamp || 0),
        new BN(result.priceMicros || 0),
        result.status === "insufficient_data",
      )
      .accountsStrict({ resolver: wallet.publicKey, prediction: key })
      .rpc();
    await store.write("jobs", id, {
      status: result.status,
      evidenceHash: digest,
      signature,
    });
    return { ...result, evidenceHash: digest, signature };
  });
}
