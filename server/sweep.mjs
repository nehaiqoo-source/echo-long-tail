import { WINDOW_MS } from "../lib/protocol.mjs";
import { resolveOne } from "./resolver.mjs";
import { mainnet } from "../lib/cluster.mjs";
export function due(data, now = Date.now()) {
  if (
    mainnet ||
    data.network !== "devnet" ||
    !process.env.ECHO_DEVNET_SIGNER ||
    !process.env.BLOB_READ_WRITE_TOKEN
  )
    return [];
  return data.predictions.filter(
    (p) =>
      (p.status === "open" && now >= p.deadlineMs + WINDOW_MS) ||
      (p.status === "sealed" && now > p.revealByMs),
  );
}
export async function sweep(items) {
  const results = [];
  for (const p of items.sort(() => Math.random() - 0.5).slice(0, 4)) {
    try {
      results.push({ id: p.id, status: (await resolveOne(p.id)).status });
    } catch {
      results.push({ id: p.id, status: "retry" });
    }
  }
  return results;
}
