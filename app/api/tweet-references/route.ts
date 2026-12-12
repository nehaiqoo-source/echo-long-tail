import { saveTweetReference } from "../../../server/tweet-reference.mjs";
import {
  sameOrigin,
  limited,
  smallJSON,
  InputError,
} from "../../../server/http.mjs";
export async function POST(request: Request) {
  if (process.env.NEXT_PUBLIC_ECHO_DEMO === "1")
    return Response.json({ error: "Read-only demo" }, { status: 403 });
  if (!sameOrigin(request))
    return Response.json({ error: "Origin rejected" }, { status: 403 });
  if (limited("tweet-reference", 30))
    return Response.json(
      { error: "Too many link requests. Try again shortly." },
      { status: 429 },
    );
  try {
    const reference = await saveTweetReference(await smallJSON(request, 2500));
    return Response.json({ reference });
  } catch (e) {
    return Response.json(
      { error: (e as Error).message },
      { status: e instanceof InputError ? e.status : 400 },
    );
  }
}
