import { terms, usdMicros } from "./protocol.mjs";
const names = { SOL: "solana", BTC: "bitcoin", ETH: "ethereum" };
export function parseUTC(text) {
  if (
    typeof text !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z$/.test(text)
  )
    throw Error("Use an explicit UTC timestamp");
  const ms = Date.parse(text);
  const expected = text.length === 17 ? text.slice(0, -1) + ":00Z" : text;
  if (
    !Number.isFinite(ms) ||
    new Date(ms).toISOString().replace(".000Z", "Z") !== expected
  )
    throw Error("Invalid UTC calendar date");
  return ms;
}
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
export function parseDraft(text) {
  if (typeof text !== "string" || text.length > 1000)
    throw Error("Use up to 1,000 characters.");
  const input = text.trim().replace(/[.!]$/, "");
  if (/\b(cross|touch|hit|reach)\b/i.test(input))
    throw Error(
      "Echo checks the price at the deadline. Use above or below and confirm the exact time.",
    );
  const m = input.match(
    /^(?:i (?:think|expect|believe) )?\$?([a-z0-9-]+)\s+(?:(?:will|to)\s+)?(?:be\s+)?(at least|at most|above|below|>=|<=)\s*\$?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,6})?)([kmb])?(?:\s+(?:at|by|on|before)\s+(.+))?$/i,
  );
  if (!m) throw Error("Try $BTC above $120K on 25 Dec 2027 at 18:30 UTC.");
  const [, symbol, comparison, price, suffix, date] = m;
  const scale = { k: 3, m: 6, b: 9 }[suffix?.toLowerCase()] || 0;
  const [whole, fraction = ""] = price.replaceAll(",", "").split(".");
  const digits = whole + fraction.padEnd(scale, "0");
  const amount =
    digits.slice(0, whole.length + scale) +
    (fraction.length > scale ? "." + fraction.slice(scale) : "");
  const asset = Object.hasOwn(names, symbol.toUpperCase())
    ? names[symbol.toUpperCase()]
    : symbol.toLowerCase();
  const draft = {
    asset,
    operator: /^(above|at least|>=)$/i.test(comparison) ? "gte" : "lte",
    targetMicros: usdMicros(amount),
  };
  if (
    !date ||
    /^(?:christmas \d{4}|tomorrow|next (?:mon|tues|wednes|thurs|fri|satur|sun)day|\d{4}-\d{2}-\d{2})$/i.test(
      date,
    )
  )
    return { ...draft, deadlineMs: null, revealByMs: null };
  const human = date.match(
    /^(\d{1,2}) ([a-z]{3}) (\d{4}) (?:at )?(\d{2}:\d{2}) UTC$/i,
  );
  let stamp = date;
  if (human) {
    const [, d, month, y, time] = human;
    stamp =
      y +
      "-" +
      String(months.indexOf(month.toLowerCase()) + 1).padStart(2, "0") +
      "-" +
      d.padStart(2, "0") +
      "T" +
      time +
      "Z";
  }
  const deadlineMs = parseUTC(stamp);
  return terms({ ...draft, deadlineMs, revealByMs: deadlineMs });
}
export function parseSyntax(text) {
  const draft = parseDraft(text);
  if (!draft.deadlineMs) throw Error("Use an explicit UTC timestamp");
  return draft;
}
