import { rows } from "../server/chain.mjs";
import { resolveOne } from "../server/resolver.mjs";
const requested = process.argv[2];
let failed = false;
const ids = requested
  ? [requested]
  : (await rows()).predictions
      .filter((p) => ["open", "sealed"].includes(p.status))
      .map((p) => p.id);
for (const id of ids) {
  try {
    console.log(JSON.stringify({ id, ...(await resolveOne(id)) }));
  } catch (e) {
    failed = true;
    console.error(JSON.stringify({ id, error: e.message }));
  }
}
if (failed) process.exitCode = 1;
