import { rows } from "../../../server/chain.mjs";
import { due, sweep } from "../../../server/sweep.mjs";
import { resolverWallet } from "../../../server/wallet.mjs";
import { storage } from "../../../server/store.mjs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 401 });
  if (!process.env.ECHO_DEVNET_SIGNER || !process.env.BLOB_READ_WRITE_TOKEN)
    return new Response(null, { status: 503 });
  const data = await rows();
  if (data.network !== "devnet") return new Response(null, { status: 403 });
  const store = storage();
  const signer = (await resolverWallet()).publicKey.toBase58();
  await store.lock("heartbeat", async () => {
    await store.write("worker", "lastRun", { signer, time: Date.now() });
    if ((await store.read("worker", "lastRun"))?.signer !== signer)
      throw Error("Storage unavailable");
  });
  const items = due(data);
  return Response.json({
    signer,
    due: items.length,
    results: await sweep(items),
  });
}
