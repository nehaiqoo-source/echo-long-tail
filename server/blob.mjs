import { get, put, del } from "@vercel/blob";
const options = { access: "private", addRandomSuffix: false };
export function blobStorage(valid) {
  const path = (group, id) =>
    "devnet/" + valid(group) + "/" + valid(id) + ".json";
  const fetchBlob = (key) => get(key, { access: "private", useCache: false });
  return {
    async read(group, id) {
      const result = await fetchBlob(path(group, id));
      return result ? new Response(result.stream).json() : null;
    },
    async write(group, id, value) {
      await put(path(group, id), JSON.stringify(value), {
        ...options,
        allowOverwrite: true,
        contentType: "application/json",
      });
    },
    async lock(id, fn) {
      const key = path("locks", id);
      const existing = await fetchBlob(key);
      if (
        existing &&
        Number(await new Response(existing.stream).text()) > Date.now()
      )
        throw Error("Already processing");
      const lock = await put(key, String(Date.now() + 360000), {
        ...options,
        ...(existing
          ? { allowOverwrite: true, ifMatch: existing.blob.etag }
          : {}),
      });
      try {
        return await fn();
      } finally {
        await del(lock.url, { ifMatch: lock.etag });
      }
    },
  };
}
