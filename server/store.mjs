import { blobStorage } from "./blob.mjs";
import { mainnet } from "../lib/cluster.mjs";
import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
export function storage(
  root = mainnet
    ? process.env.ECHO_MAINNET_DATA_DIR || ".echo/mainnet-data"
    : process.env.ECHO_DATA_DIR || ".echo/data",
) {
  const valid = (id) => {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id))
      throw Error("Invalid storage identifier");
    return id;
  };
  if (!mainnet && process.env.BLOB_READ_WRITE_TOKEN) return blobStorage(valid);
  return {
    async read(group, id) {
      try {
        return JSON.parse(
          await readFile(
            join(
              /*turbopackIgnore: true*/ root,
              valid(group),
              valid(id) + ".json",
            ),
            "utf8",
          ),
        );
      } catch (e) {
        if (e.code === "ENOENT") return null;
        throw e;
      }
    },
    async write(group, id, value) {
      const dir = join(/*turbopackIgnore: true*/ root, valid(group));
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const target = join(dir, valid(id) + ".json");
      const tmp = target + "." + randomUUID();
      await writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
      await rename(tmp, target);
    },
    async lock(id, fn) {
      const dir = join(/*turbopackIgnore: true*/ root, "locks");
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const path = join(dir, valid(id));
      try {
        await mkdir(path);
      } catch (e) {
        if (e.code === "EEXIST")
          throw Error("Resolution is already running; retry later");
        throw e;
      }
      try {
        return await fn();
      } finally {
        await rm(path, { recursive: true, force: true });
      }
    },
  };
}
