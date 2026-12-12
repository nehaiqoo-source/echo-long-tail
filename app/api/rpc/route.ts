import { rpc, checkProxyNetwork } from "../../../server/chain.mjs";
import {
  limited,
  sameOrigin,
  smallJSON,
  InputError,
} from "../../../server/http.mjs";
const allowed = new Set([
  "getLatestBlockhash",
  "getBlockHeight",
  "getSignatureStatuses",
  "sendTransaction",
  "getGenesisHash",
  "getAccountInfo",
  "getBalance",
  "getVersion",
  "simulateTransaction",
]);
export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_ECHO_DEMO === "1")
    return Response.json({ error: "Read-only demo" }, { status: 403 });
  if (!sameOrigin(request))
    return Response.json({ error: "Origin rejected" }, { status: 403 });
  if (limited("rpc", 240))
    return Response.json({ error: "RPC busy; retry shortly" }, { status: 429 });
  try {
    const body = await smallJSON(request, 18000);
    if (
      Array.isArray(body) ||
      body.jsonrpc !== "2.0" ||
      !allowed.has(body.method)
    )
      return Response.json({ error: "RPC method rejected" }, { status: 400 });
    await checkProxyNetwork();
    const response = await fetch(rpc(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
      redirect: "error",
    });
    return new Response(await response.text(), {
      status: response.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    if (e instanceof InputError)
      return Response.json({ error: e.message }, { status: e.status });
    return Response.json({ error: "RPC request failed" }, { status: 502 });
  }
}
