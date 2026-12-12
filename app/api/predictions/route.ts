import { rows } from "../../../server/chain.mjs";
import verificationWallets from "../../../lib/verification-wallets.json";
import { reputation } from "../../../lib/protocol.mjs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const data = await rows();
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
