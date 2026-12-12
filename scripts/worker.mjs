import { rows } from "../server/chain.mjs";
import { resolveOne } from "../server/resolver.mjs";
let stop = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    stop = true;
  });
const last = new Map(),
  backoff = new Map();
while (!stop) {
  try {
    const { predictions } = await rows();
    for (const p of predictions) {
      if (stop) break;
      if (!["open", "sealed"].includes(p.status)) continue;
      const failure = backoff.get(p.id);
      if (failure && Date.now() < failure.retryAt) continue;
      try {
        const result = await resolveOne(p.id);
        backoff.delete(p.id);
        const state = result.status;
        if (last.get(p.id) !== state) {
          last.set(p.id, state);
          console.log(JSON.stringify({ id: p.id, ...result }));
        }
      } catch (e) {
        const attempts = (failure?.attempts || 0) + 1;
        backoff.set(p.id, {
          attempts,
          retryAt:
            Date.now() + Math.min(900000, 30000 * 2 ** Math.min(attempts, 5)),
        });
        console.error(JSON.stringify({ id: p.id, error: e.message, attempts }));
      }
    }
  } catch (e) {
    console.error(JSON.stringify({ error: e.message }));
  }
  for (let i = 0; i < 60 && !stop; i++)
    await new Promise((r) => setTimeout(r, 1000));
}
