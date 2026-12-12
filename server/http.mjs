const buckets = new Map();
export function limited(key, max = 30) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || now - b.start >= 60000) {
    if (buckets.size > 10000) buckets.clear();
    buckets.set(key, { start: now, count: 1 });
    return false;
  }
  return ++b.count > max;
}
export function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export async function smallJSON(request, max = 5000) {
  if (Number(request.headers.get("content-length")) > max)
    throw new InputError("Request is too large", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new InputError("Missing request body");
  let size = 0;
  const chunks = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new InputError("Request is too large", 413);
    }
    chunks.push(value);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new InputError("Invalid JSON body");
  }
  if (!body || typeof body !== "object")
    throw new InputError("Expected a JSON object");
  return body;
}
