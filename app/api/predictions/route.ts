import { after } from "next/server";
import { due, sweep } from "../../../server/sweep.mjs";
let nextRun = 0;
export const maxDuration = 120;
import { rows } from "../../../server/chain.mjs";
import verificationWallets from "../../../lib/verification-wallets.json";
import { reputation } from "../../../lib/protocol.mjs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const data = await rows();
    const items = due(data);
    if (items.length && Date.now() > nextRun) {
      nextRun = Date.now() + 60000;
      after(async () => {
        await sweep(items);
      });
    }
    return Response.json(
      {
        ...data,
        leaderboard: reputation(
          data.predictions.filter(
            (p: { owner: string }) =>
              data.network !== "devnet" ||
              !verificationWallets.includes(p.owner),
          ),
        ),
        passports: reputation(data.predictions),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 503 });
  }
}
