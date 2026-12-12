import {
  catalog,
  detectTokens,
  readTweet,
} from "../../../server/token-detection.mjs";
import {
  limited,
  sameOrigin,
  smallJSON,
  InputError,
} from "../../../server/http.mjs";
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json({ error: "Origin rejected" }, { status: 403 });
  if (limited("token-detection", 120))
    return Response.json(
      { error: "Token lookup limit reached. Retry in a minute." },
      { status: 429 },
    );
  try {
    const { text, tweetUrl } = await smallJSON(request, 15000);
    if (tweetUrl && limited("tweet-text", 20))
      return Response.json(
        { error: "X lookup limit reached. Paste the tweet text instead." },
        { status: 429 },
      );
    const source = tweetUrl ? await readTweet(tweetUrl) : { text };
    if (
      typeof source.text !== "string" ||
      !source.text.trim() ||
      source.text.length > 10000
    )
      throw new InputError("Use 1 to 10,000 characters of prediction text");
    const data = await catalog();
    return Response.json(
      {
        ...detectTokens(source.text, data.index),
        text: source.text,
        source: tweetUrl ? "x-oembed" : "sentence",
        catalogRetrievedAt: data.retrievedAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return Response.json(
      { error: (e as Error).message },
      { status: e instanceof InputError ? e.status : 400 },
    );
  }
}
