import { mainnet } from "./cluster.mjs";
// V2 is deliberately separate from the unchanged v1 prototype.
import { PublicKey } from "@solana/web3.js";
export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const MAINNET_GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
export const REGISTRY_GENESIS = mainnet ? MAINNET_GENESIS : DEVNET_GENESIS;
export const WINDOW_MS = 3600000;
export const RULE = "first-sample-at-or-after-deadline-within-1h";
const encoder = new TextEncoder();
export function terms(p) {
  if (
    !p ||
    (p.version !== undefined && p.version !== 2) ||
    typeof p.asset !== "string" ||
    !/^[a-z0-9-]{1,100}$/.test(p.asset) ||
    !["gte", "lte"].includes(p.operator) ||
    !Number.isSafeInteger(p.targetMicros) ||
    p.targetMicros <= 0 ||
    !Number.isSafeInteger(p.deadlineMs) ||
    p.deadlineMs <= 0 ||
    p.deadlineMs > 8640000000000000 - WINDOW_MS ||
    !Number.isSafeInteger(p.revealByMs) ||
    p.revealByMs <= 0 ||
    p.revealByMs > p.deadlineMs
  )
    throw Error("Invalid prediction terms");
  return {
    version: 2,
    asset: p.asset,
    operator: p.operator,
    targetMicros: p.targetMicros,
    deadlineMs: p.deadlineMs,
    revealByMs: p.revealByMs,
    currency: "usd",
    rule: RULE,
  };
}
export function usdMicros(value) {
  if (typeof value !== "string" || !/^\d{1,10}(\.\d{1,6})?$/.test(value))
    throw Error("Use a positive USD amount with at most six decimal places");
  const [a, b = ""] = value.split(".");
  const n = BigInt(a) * 1000000n + BigInt(b.padEnd(6, "0"));
  if (n <= 0n || n > BigInt(Number.MAX_SAFE_INTEGER))
    throw Error("USD amount is outside the supported range");
  return Number(n);
}
export function u64(value) {
  if (
    (typeof value === "number" && !Number.isSafeInteger(value)) ||
    (typeof value === "string" && !/^\d{1,20}$/.test(value)) ||
    !["number", "string", "bigint"].includes(typeof value)
  )
    throw Error("Invalid u64");
  const n = BigInt(value);
  if (n < 0n || n > 0xffffffffffffffffn) throw Error("Invalid u64");
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, n, true);
  return out;
}
export function hexBytes(hex) {
  if (typeof hex !== "string" || !/^([0-9a-f]{2})+$/.test(hex))
    throw Error("Invalid hex");
  return Uint8Array.from(hex.match(/../g).map((x) => parseInt(x, 16)));
}
export const toHex = (bytes) =>
  Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join("");
export function canonical(
  p,
  salt,
  { programId, network = REGISTRY_GENESIS, owner, nonce },
) {
  const n = terms(p);
  if (!/^[a-f0-9]{64}$/.test(salt)) throw Error("Salt must be 32 bytes");
  const asset = encoder.encode(n.asset);
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, asset.length, true);
  const chunks = [
    encoder.encode("echo-v2\0"),
    new PublicKey(programId).toBytes(),
    new PublicKey(network).toBytes(),
    new PublicKey(owner).toBytes(),
    u64(nonce),
    len,
    asset,
    Uint8Array.of(n.operator === "gte" ? 0 : 1),
    u64(n.targetMicros),
    u64(n.deadlineMs),
    u64(n.revealByMs),
    hexBytes(salt),
  ];
  const out = new Uint8Array(chunks.reduce((s, c) => s + c.length, 0));
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}
export async function commitmentV2(p, salt, domain) {
  return toHex(
    new Uint8Array(
      await globalThis.crypto.subtle.digest(
        "SHA-256",
        canonical(p, salt, domain),
      ),
    ),
  );
}
export function observe(p, samples, now) {
  const n = terms(p);
  if (!Number.isSafeInteger(now) || now < 0)
    throw Error("Invalid observation time");
  // Wait for the complete committed window before finalizing a result.
  if (now < n.deadlineMs + WINDOW_MS) return { status: "pending" };
  if (!Array.isArray(samples)) throw Error("Invalid samples");
  const eligible = samples.filter(
    (s) =>
      Array.isArray(s) &&
      s.length === 2 &&
      Number.isSafeInteger(s[0]) &&
      s[0] >= n.deadlineMs &&
      s[0] <= n.deadlineMs + WINDOW_MS,
  );
  if (!eligible.length) return { status: "insufficient_data" };
  eligible.sort((a, b) => a[0] - b[0]);
  const [timestamp, price] = eligible[0];
  if (eligible.some((s) => s[0] === timestamp && s[1] !== price))
    return { status: "conflicting_data" };
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0)
    return { status: "insufficient_data" };
  // Provider JSON numbers are rounded to the nearest USD micro, half upward.
  const micros = Math.round(price * 1e6);
  if (!Number.isSafeInteger(micros) || micros <= 0)
    return { status: "insufficient_data" };
  return {
    status: (
      n.operator === "gte" ? micros >= n.targetMicros : micros <= n.targetMicros
    )
      ? "correct"
      : "incorrect",
    timestamp,
    priceMicros: micros,
  };
}
export function reputation(rows) {
  const map = new Map();
  for (const p of rows) {
    const r = map.get(p.owner) || {
      owner: p.owner,
      total: 0,
      correct: 0,
      incorrect: 0,
      expired: 0,
      insufficient: 0,
      pending: 0,
    };
    r.total++;
    if (p.status === "correct") r.correct++;
    else if (p.status === "incorrect") r.incorrect++;
    else if (p.status === "expired") r.expired++;
    else if (p.status === "insufficient_data") r.insufficient++;
    else r.pending++;
    map.set(p.owner, r);
  }
  return [...map.values()]
    .map((r) => {
      const n = r.correct + r.incorrect;
      const z = 1.96;
      const q = n ? r.correct / n : 0;
      const score = n
        ? (q +
            (z * z) / (2 * n) -
            z * Math.sqrt((q * (1 - q) + (z * z) / (4 * n)) / n)) /
          (1 + (z * z) / n)
        : 0;
      return { ...r, resolved: n, accuracy: n ? q : null, score };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.resolved - a.resolved ||
        a.owner.localeCompare(b.owner),
    );
}
