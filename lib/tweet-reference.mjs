import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { Buffer } from "buffer";
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
export function normalizeTweetUrl(value) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || value.length > 1000)
    throw Error("Paste a valid X or Twitter post link");
  if (!value.trim()) return null;
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw Error("Paste the full https://x.com/.../status/... link");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    ![
      "x.com",
      "www.x.com",
      "mobile.x.com",
      "twitter.com",
      "www.twitter.com",
      "mobile.twitter.com",
    ].includes(url.hostname)
  )
    throw Error("Use an HTTPS post link from x.com or twitter.com");
  const match = url.pathname.match(
    /^\/([a-zA-Z0-9_]{1,50})\/status\/([1-9][0-9]{0,19})\/?$/,
  );
  const web = url.pathname.match(/^\/i\/web\/status\/([1-9][0-9]{0,19})\/?$/);
  if (web) return `https://x.com/i/web/status/${web[1]}`;
  if (!match)
    throw Error(
      "Use a link to a specific X post, including /status/ and its post ID",
    );
  return `https://x.com/${match[1].toLowerCase()}/status/${match[2]}`;
}
export function tweetMemo({ programId, network, prediction, owner }, url) {
  const canonical = normalizeTweetUrl(url);
  if (!canonical) throw Error("X post link is required");
  for (const key of [programId, network, prediction, owner]) new PublicKey(key);
  return JSON.stringify([
    "echo-tweet-v1",
    programId,
    network,
    prediction,
    owner,
    canonical,
  ]);
}
export function attachTweetMemo(transaction, domain, url) {
  return transaction.add(
    new TransactionInstruction({
      programId: new PublicKey(MEMO_PROGRAM_ID),
      keys: [
        {
          pubkey: new PublicKey(domain.owner),
          isSigner: true,
          isWritable: false,
        },
      ],
      data: Buffer.from(tweetMemo(domain, url), "utf8"),
    }),
  );
}
