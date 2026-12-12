import { storage } from "../../../../server/store.mjs";
import { verifyEvidence } from "../../../../server/evidence.mjs";
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!/^[a-f0-9]{64}$/.test(id))
    return Response.json({ error: "Invalid evidence hash" }, { status: 400 });
  try {
    let evidence = await storage().read("evidence", id);
    if (!evidence && process.env.NEXT_PUBLIC_ECHO_DEMO === "1") {
      const records = [
        (await import("../../../../docs/verification/evidence-public.json"))
          .default,
        (await import("../../../../docs/verification/evidence-sealed.json"))
          .default,
      ];
      evidence = records.find((record) => record.hash === id)?.evidence;
    }
    if (!evidence)
      return Response.json(
        { error: "Evidence not found on this server" },
        { status: 404 },
      );
    verifyEvidence(evidence, id);
    return Response.json(
      { hash: id, evidence },
      { headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
    );
  } catch {
    return Response.json(
      { error: "Evidence integrity check failed" },
      { status: 500 },
    );
  }
}
