import { createHash } from "node:crypto";
import { terms, WINDOW_MS } from "../lib/protocol.mjs";
const hash = (text) => createHash("sha256").update(text).digest("hex");
let nextRequest = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export class CoinGecko {
  constructor({
    key = process.env.COINGECKO_API_KEY,
    fetcher = fetch,
    pause = sleep,
    rpm = Number(process.env.COINGECKO_RPM || 120),
  } = {}) {
    if (!key) throw Error("Configure COINGECKO_API_KEY on the server");
    if (!Number.isFinite(rpm) || rpm < 1 || rpm > 500)
      throw Error("COINGECKO_RPM must be between 1 and 500");
    Object.assign(this, { key, fetcher, pause, rpm });
  }
  async history(prediction, now = Date.now()) {
    const p = terms(prediction);
    if (now < p.deadlineMs + WINDOW_MS)
      throw Error("Observation window is still open");
    const query = {
      vs_currency: "usd",
      from: String(Math.floor(p.deadlineMs / 1000)),
      to: String(Math.ceil((p.deadlineMs + WINDOW_MS) / 1000)),
      precision: "full",
    };
    // No interval override: Analyst support documentation and the reference disagree.
    const url = new URL(
      `https://pro-api.coingecko.com/api/v3/coins/${p.asset}/market_chart/range`,
    );
    url.search = new URLSearchParams(query).toString();
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = Math.max(0, nextRequest - Date.now());
      nextRequest =
        Math.max(Date.now(), nextRequest) + Math.ceil(60000 / this.rpm);
      if (wait) await this.pause(wait);
      let res;
      try {
        res = await this.fetcher(url, {
          headers: { "x-cg-pro-api-key": this.key, accept: "application/json" },
          signal: AbortSignal.timeout(15000),
          redirect: "error",
        });
      } catch {
        if (attempt === 3)
          throw Error("CoinGecko request failed after four attempts");
        await this.pause(500 * 2 ** attempt);
        continue;
      }
      if (res.status === 429 || res.status >= 500) {
        if (attempt === 3)
          throw Error(`CoinGecko temporarily unavailable (${res.status})`);
        const retry = res.headers.get("retry-after");
        const seconds = Number(retry);
        const date = Date.parse(retry || "");
        const backoff = retry
          ? Number.isFinite(seconds)
            ? seconds * 1000
            : Math.max(0, date - Date.now())
          : 500 * 2 ** attempt;
        await this.pause(
          Math.min(60000, Number.isFinite(backoff) ? backoff : 1000),
        );
        continue;
      }
      if (!res.ok)
        throw Error(
          `CoinGecko rejected the request (${res.status}); check the key and plan`,
        );
      const raw = await res.text();
      if (raw.length > 2_000_000)
        throw Error("CoinGecko response exceeds the evidence limit");
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        throw Error("CoinGecko returned invalid JSON");
      }
      if (
        !payload ||
        !Array.isArray(payload.prices) ||
        payload.prices.some(
          (s) =>
            !Array.isArray(s) ||
            s.length !== 2 ||
            !Number.isSafeInteger(s[0]) ||
            typeof s[1] !== "number" ||
            !Number.isFinite(s[1]) ||
            s[1] < 0,
        )
      )
        throw Error("CoinGecko returned an invalid price series");
      return {
        provider: "CoinGecko",
        endpoint: url.origin + url.pathname,
        query,
        retrievedAt: new Date().toISOString(),
        httpStatus: res.status,
        payloadHash: hash(raw),
        raw,
        samples: payload.prices,
      };
    }
  }
}
export { hash };
