import { decodeHTML } from "entities";
import { normalizeTweetUrl } from "../lib/tweet-reference.mjs";

// Token metadata helps draft terms. It is never resolution evidence.
const safeId = /^[a-z0-9-]{1,100}$/;
// Deliberate product aliases, not a popularity guess. Each ID and symbol must
// still exist in the live catalogue. Never substitute another coin if absent.
const preferredTickers = Object.assign(Object.create(null), {
  btc: "bitcoin",
  eth: "ethereum",
  sol: "solana",
  bnb: "binancecoin",
  xrp: "ripple",
  ada: "cardano",
  doge: "dogecoin",
  dot: "polkadot",
  avax: "avalanche-2",
  link: "chainlink",
  ltc: "litecoin",
  bch: "bitcoin-cash",
  shib: "shiba-inu",
  bonk: "bonk",
  wif: "dogwifcoin",
  pepe: "pepe",
  arb: "arbitrum",
  op: "optimism",
  sui: "sui",
  apt: "aptos",
  near: "near",
  inj: "injective-protocol",
  tia: "celestia",
  jup: "jupiter-exchange-solana",
  ray: "raydium",
  pyth: "pyth-network",
  orca: "orca",
  trx: "tron",
  ton: "the-open-network",
  uni: "uniswap",
  aave: "aave",
  usdc: "usd-coin",
  usdt: "tether",
  wbtc: "wrapped-bitcoin",
});
function tickerMatches(index, ticker) {
  const matches = index.symbols.get(ticker) || [];
  const preferred = preferredTickers[ticker];
  return preferred ? matches.filter((coin) => coin.id === preferred) : matches;
}
const ignored = new Set(
  `a an the and or but if then than to for from with without of in on at by as is are was were be been being it its this that these those i me my we us our you your he she they them their will would could should can may might must do does did have has had not no yes just now today tomorrow yesterday next last day week month year time price target above below over under hit reach prediction predict think believe expect see go going up down all any some more most less much very only also even still into out about after before until when where why how what which who new one two three token coin crypto market buy sell long short record call sign make get gets got want need please really like look than so much too there here near link ray op good nice great text sentence public private sealed usd dollar dollars`.split(
    /\s+/,
  ),
);
const normalized = (value) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}-]+/gu, " ")
    .trim();
function add(map, alias, coin) {
  if (!alias) return;
  const values = map.get(alias) || [];
  if (!values.some((v) => v.id === coin.id)) values.push(coin);
  map.set(alias, values);
}
export function coinIndex(coins) {
  if (!Array.isArray(coins) || !coins.length || coins.length > 100000)
    throw Error("CoinGecko returned an invalid coin list");
  const names = new Map(),
    symbols = new Map();
  for (const row of coins) {
    if (
      !row ||
      typeof row.id !== "string" ||
      !safeId.test(row.id) ||
      typeof row.name !== "string" ||
      typeof row.symbol !== "string"
    )
      continue;
    const coin = {
      id: row.id,
      name: row.name.slice(0, 160),
      symbol: row.symbol.slice(0, 50),
    };
    add(names, normalized(row.name), coin);
    add(names, normalized(row.id), coin);
    add(names, normalized(row.id.replaceAll("-", " ")), coin);
    add(symbols, normalized(row.symbol), coin);
  }
  if (!names.size) throw Error("CoinGecko returned no usable coin IDs");
  return { names, symbols };
}
export function detectTokens(text, index) {
  if (typeof text !== "string" || !text.trim() || text.length > 10000)
    throw Error("Use 1 to 10,000 characters of tweet or prediction text");
  // URLs and handles are not token mentions. Dollar amounts are not cashtags.
  const clean = text
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/@[\p{L}\p{N}_]+/gu, " ");
  const tags = [
    ...clean.matchAll(
      /(?:^|[^\p{L}\p{N}_$])\$([a-zA-Z][a-zA-Z0-9-]{0,49})(?![\p{L}\p{N}_-])/gu,
    ),
  ].map((m) => m[1].toLowerCase());
  const found = new Map();
  const matched = [];
  const collect = (mention, values) => {
    matched.push(mention);
    for (const coin of values || []) found.set(coin.id, coin);
  };
  const unknown = [];
  if (tags.length) {
    for (const tag of new Set(tags)) {
      const values =
        preferredTickers[tag] || index.symbols.has(tag)
          ? tickerMatches(index, tag)
          : index.names.get(tag);
      if (!values?.length) unknown.push("$" + tag.toUpperCase());
      else collect("$" + tag.toUpperCase(), values);
    }
  } else {
    const words = normalized(clean.replace(/\$[\p{L}\p{N}_-]+/gu, " ")).split(
      /\s+/,
    );
    const spans = [];
    for (let start = 0; start < words.length; start++) {
      for (let size = Math.min(8, words.length - start); size >= 1; size--) {
        const phrase = words.slice(start, start + size).join(" ");
        if (size === 1 && (phrase.length < 3 || ignored.has(phrase))) continue;
        const values = preferredTickers[phrase]
          ? tickerMatches(index, phrase)
          : index.names.get(phrase);
        if (values?.length) {
          spans.push({ start, end: start + size, phrase, values });
          break;
        }
      }
    }
    // A full name such as Bitcoin Cash takes precedence over its shorter parts.
    spans.sort((a, b) => b.end - b.start - (a.end - a.start));
    const used = new Set();
    for (const span of spans) {
      if (
        Array.from(
          { length: span.end - span.start },
          (_, i) => i + span.start,
        ).some((i) => used.has(i))
      )
        continue;
      for (let i = span.start; i < span.end; i++) used.add(i);
      collect(span.phrase, span.values);
    }
    // Bare tickers require uppercase spelling to avoid treating ordinary words as coins.
    for (const m of clean.matchAll(
      /(?<![\p{L}\p{N}_$])([A-Z][A-Z0-9]{1,14})(?![\p{L}\p{N}_])/gu,
    )) {
      if (m[1] === "USD") continue;
      const values = tickerMatches(index, m[1].toLowerCase());
      if (values) collect(m[1], values);
    }
  }
  const candidates = [...found.values()].sort((a, b) =>
    a.id.localeCompare(b.id),
  );
  return {
    asset: candidates.length === 1 && !unknown.length ? candidates[0].id : null,
    candidates: candidates.slice(0, 100),
    total: candidates.length,
    matched: [...new Set(matched)],
    unknown,
  };
}
export async function boundedJSON(response, max) {
  if (!response.ok) throw Error(`Upstream request failed (${response.status})`);
  const reader = response.body?.getReader();
  if (!reader) throw Error("Upstream response is empty");
  const parts = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw Error("Upstream response exceeds the size limit");
    }
    parts.push(value);
  }
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
export function createCatalog({
  fetcher = fetch,
  key = process.env.COINGECKO_API_KEY,
  now = Date.now,
} = {}) {
  let cached,
    expires = 0,
    pending,
    retryAt = 0;
  return async () => {
    if (cached && now() < expires) return cached;
    if (pending) return pending;
    if (now() < retryAt)
      throw Error(
        "Token lookup is temporarily unavailable. Enter the CoinGecko ID manually.",
      );
    pending = (async () => {
      const base = key
        ? "https://pro-api.coingecko.com"
        : "https://api.coingecko.com";
      const response = await fetcher(
        base + "/api/v3/coins/list?include_platform=false",
        {
          headers: key ? { "x-cg-pro-api-key": key } : {},
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        },
      );
      const data = await boundedJSON(response, 10000000);
      cached = {
        index: coinIndex(data),
        retrievedAt: new Date(now()).toISOString(),
      };
      expires = now() + 3600000;
      return cached;
    })();
    try {
      return await pending;
    } catch {
      retryAt = now() + 30000;
      throw Error(
        "CoinGecko token lookup is unavailable. Enter the asset ID manually or retry shortly.",
      );
    } finally {
      pending = null;
    }
  };
}
export const catalog = createCatalog();
export async function readTweet(value, { fetcher = fetch } = {}) {
  const url = normalizeTweetUrl(value);
  if (!url) throw Error("Paste a specific X post link");
  const endpoint = new URL("https://publish.x.com/oembed");
  endpoint.search = new URLSearchParams({
    url,
    omit_script: "true",
    hide_thread: "true",
    dnt: "true",
  }).toString();
  let body;
  try {
    body = await boundedJSON(
      await fetcher(endpoint, {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      }),
      200000,
    );
  } catch {
    throw Error(
      "X could not return this public post. Paste its text into the sentence field to detect the token.",
    );
  }
  // Extract only the post paragraph, never execute or return provider HTML.
  const paragraph =
    typeof body.html === "string" &&
    body.html.match(/<blockquote\b[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i);
  if (!paragraph)
    throw Error(
      "X did not return readable post text. Paste the tweet text instead.",
    );
  const text = decodeHTML(
    paragraph[1].replace(/<br\s*\/?\s*>/gi, "\n").replace(/<[^>]*>/g, ""),
  );
  if (!text.trim() || text.length > 10000)
    throw Error(
      "The post text is empty or too long. Paste a shorter excerpt instead.",
    );
  return { text, url };
}
