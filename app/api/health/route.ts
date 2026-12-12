import { mainnet } from "../../../lib/cluster.mjs";
import { health } from "../../../server/chain.mjs";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    return Response.json(await health());
  } catch (e) {
    return Response.json({
      configured: false,
      network: mainnet ? "mainnet" : "devnet",
      message: (e as Error).message,
      coingeckoConfigured: Boolean(process.env.COINGECKO_API_KEY),
    });
  }
}
