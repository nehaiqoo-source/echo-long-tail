import { parseSyntax } from "../../../server/parser.mjs";
import {
  limited,
  sameOrigin,
  smallJSON,
  InputError,
} from "../../../server/http.mjs";
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json({ error: "Origin rejected" }, { status: 403 });
  if (limited("parser", 10))
    return Response.json(
      { error: "Parser limit reached. Try again in a minute." },
      { status: 429 },
    );
  try {
    const { text } = await smallJSON(request);
    return Response.json({
      parser: "supported-syntax",
      terms: parseSyntax(text),
    });
  } catch (e) {
    return Response.json(
      { error: (e as Error).message },
      { status: e instanceof InputError ? e.status : 400 },
    );
  }
}
