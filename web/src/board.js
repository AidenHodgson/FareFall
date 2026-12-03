// The fares board: best current fare per route, from the latest price check.
import { CITY, MIN_SAVINGS, SALE_DROP, airlineName, regionOf } from "./data.js";
import { esc, money, niceDate } from "./ui.js";

export function flightsUrl(o, d, dep, ret) {
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${o} to ${d} on ${dep} through ${ret}`)}`;
}

// The latest checked price for every flight (route, cabin and dates) from the last day.
// One row per flight, so a given trip shows the same number on every page and to everyone,
// however many people watch the route and whichever trip length was checked last.
export const FRESH_HOURS = 24;
//
// Building it reads every price from the last day (thousands of rows), and nearly every page,
// the app, the connector and chat need it. So it's built at most once every BOARD_TTL_MIN minutes
// and shared: in this instance's memory for a minute, and in KV (CACHE_KV) for every data center.
// When the saved copy is old but no new prices have landed since (and it's the same day), it's
// reused without touching the prices table.
const BOARD_KEY = "board:v1";
const BOARD_TTL_MIN = 30; // a build reads about 18,000 rows on live data (Dec 1), so at most ~48 a day
let boardMem = null; // { at, data }

export async function latestRows(env) {
  const now = Date.now();
  if (boardMem && now - boardMem.at < 60_000) return boardMem.data;
  const kv = env.CACHE_KV;
  let snap = null;
  if (kv) { try { snap = await kv.get(BOARD_KEY, { type: "json", cacheTtl: 60 }); } catch {} }
  if (snap?.data && now - snap.at < BOARD_TTL_MIN * 60_000) {
    boardMem = { at: now, data: snap.data };
    return snap.data;
  }
  const last = await env.DB.prepare("SELECT MAX(checked_at) AS t FROM prices").first();
  const day = new Date().toISOString().slice(0, 10);
  const data = snap?.data && snap.day === day && snap.data.checkedAt === (last?.t || null)
    ? snap.data
    : await buildBoard(env, last?.t);
  if (kv) { try { await kv.put(BOARD_KEY, JSON.stringify({ at: now, day, data })); } catch {} }
  boardMem = { at: now, data };
  return data;
}

async function buildBoard(env, lastT) {
  if (!lastT) return { rows: [], checkedAt: null };
  const { results } = await env.DB.prepare(
    `SELECT p.origin, p.destination, p.cabin, p.depart_date, p.return_date, p.price, p.typical, p.range_low,
            p.range_high, p.airline, p.stops, p.airline_prices, p.checked_at
     FROM prices p
     JOIN (SELECT MAX(id) AS id FROM prices INDEXED BY idx_prices_checked -- else SQLite walks the whole table
           WHERE checked_at >= datetime(?, '-${FRESH_HOURS} hours') AND depart_date > date('now')
           GROUP BY origin, destination, cabin, depart_date, return_date) x ON x.id = p.id`
  ).bind(lastT).all();
  return { rows: results, checkedAt: lastT };
}

/**
 * Best fare per route. The headline price is always the cheapest flight on any airline,
 * so it matches what everyone else sees for that route.
 * airlines: a person's airlines. When given, each route also gets .mine, the best fare on
 *   those airlines (null when none of them showed up), shown beside the headline.
 * mode 'only' (a filter someone picked on a page, like /fares?airline=DL): the headline
 *   itself comes from those airlines, and routes they don't fly are dropped.
 * keep(row): optional filter on routes (a person's watch list).
 */
export function bestPerRoute(rows, { airlines = [], mode = "prefer", keep = null } = {}) {
  const byRoute = new Map();
  for (const r of rows) {
    if (keep && !keep(r)) continue;
    const key = `${r.origin}-${r.destination}-${r.cabin}`;
    if (!byRoute.has(key)) byRoute.set(key, []);
    byRoute.get(key).push(r);
  }
  const pick = (cands) => [...cands].sort((a, b) => (b.pct ?? -999) - (a.pct ?? -999) || a.price - b.price)[0];
  const out = [];
  for (const [, list] of byRoute) {
    const filterOnly = mode === "only" && airlines.length;
    const cands = list.map((r) => fareFor(r, filterOnly ? airlines : [])).filter(Boolean);
    if (!cands.length) continue;
    const best = pick(cands);
    best.saleDates = cands.filter((c) => c.sale).length;
    best.checked = cands.length;
    best.avg = Math.round(cands.reduce((t, c) => t + c.price, 0) / cands.length);
    if (airlines.length && !filterOnly) {
      const own = list.map((r) => fareFor(r, airlines)).filter(Boolean);
      best.mine = own.length ? pick(own) : null;
      best.mineAirlines = airlines;
    }
    out.push(best);
  }
  return out;
}

export function fareFor(r, airlines) {
  let price = r.price;
  let carrier = (r.airline || "").split(",").filter(Boolean);
  let stops = r.stops;
  if (airlines.length) {
    let per = {};
    try { per = JSON.parse(r.airline_prices || "{}"); } catch {}
    const hits = airlines.filter((a) => per[a] != null).map((a) => [a, per[a]]);
    if (!hits.length) return null;
    hits.sort((a, b) => a[1] - b[1]);
    price = hits[0][1];
    if (!carrier.includes(hits[0][0]) || price !== r.price) {
      carrier = [hits[0][0]];
      stops = null; // only known for the overall cheapest itinerary
    }
  }
  const t = r.typical;
  const pct = t ? Math.round((100 * (t - price)) / t) : null;
  const sale = !!(t && r.range_low && price < r.range_low && pct >= SALE_DROP && t - price >= MIN_SAVINGS);
  return {
    origin: r.origin, destination: r.destination, depart: r.depart_date, ret: r.return_date,
    price, typical: t, rangeLow: r.range_low, rangeHigh: r.range_high, pct, sale,
    good: !sale && pct != null && pct >= 15, carrier, stops, region: regionOf(r.destination),
  };
}

export function sortFares(list, sort) {
  return [...list].sort(sort === "price"
    ? (a, b) => a.price - b.price
    : (a, b) => (b.pct ?? -999) - (a.pct ?? -999) || a.price - b.price);
}

// Sales first, then the biggest drop, then the cheapest
export const dealOrder = (list) => [...list].sort((a, b) =>
  (b.sale ? 1 : 0) - (a.sale ? 1 : 0) || (b.pct ?? -999) - (a.pct ?? -999) || a.price - b.price);

/**
 * Deals on a person's airlines first, then everything else (the deals page and the app).
 * fares: from bestPerRoute(rows, { airlines }). A route goes in `yours` when the best fare on
 * those airlines is itself a sale or 15%+ under typical. That card shows the airline's own fare,
 * with the cheapest on any airline as a note when it's lower. Every other route that's a deal
 * goes in `others` with the usual headline fare, so each route shows up once.
 * best: sales only, no "getting close" fares.
 */
export function splitByAirline(fares, { best = false } = {}) {
  const deal = (f) => !!f && (best ? f.sale : f.sale || f.good);
  const yours = [], others = [];
  for (const f of fares) {
    if (f.mineAirlines && deal(f.mine)) {
      const lower = f.price < f.mine.price;
      const who = f.carrier.length ? ` (${airlineName(f.carrier[0])})` : "";
      yours.push({ ...f.mine, note: lower ? `Cheapest on any airline: ${money(f.price)}${who}` : "" });
    } else if (deal(f)) others.push(f);
  }
  return { yours: dealOrder(yours), others: dealOrder(others) };
}

// "On Delta: $722", when someone picked airlines and the cheapest flight isn't on them
export function mineNote(f) {
  if (!f.mineAirlines) return "";
  const names = f.mineAirlines.slice(0, 2).map(airlineName).join(" or ");
  if (!f.mine) return `No ${names} flights found`;
  if (f.mine.price === f.price && f.mine.depart === f.depart && f.mine.ret === f.ret) return "";
  return `On ${names}: ${money(f.mine.price)}`;
}
const mineLine = (f) => { const n = f.note || mineNote(f); return n ? `<br><span class="mine">${esc(n)}</span>` : ""; };

export function fareCard(f, airlineFilter = "") {
  const who = f.carrier.length ? f.carrier.slice(0, 2).map(airlineName).join(" + ") : "";
  const how = f.stops === 0 ? "nonstop" : f.stops ? `${f.stops} stop${f.stops > 1 ? "s" : ""}` : "";
  const badge = f.sale ? `<span class="badge sale">Sale &middot; ${f.pct}% off</span>`
    : f.good ? `<span class="badge good">${f.pct}% under usual</span>`
    : f.pct != null && f.pct > 0 ? `<span class="badge">${f.pct}% under usual</span>`
    : f.pct != null ? `<span class="badge">About usual</span>` : "";
  const nights = Math.round((new Date(f.ret) - new Date(f.depart)) / 86400000);
  return `<a class="fare${f.sale ? " sale" : ""}" href="/r/${f.origin}-${f.destination}${f.carrier.length === 1 && airlineFilter ? `?airline=${airlineFilter}` : ""}">
    <div class="head">
      <div><div class="to">${esc(CITY[f.origin] || f.origin)} to</div><div class="city">${esc(CITY[f.destination] || f.destination)}</div></div>
      <div><div class="price">${money(f.price)}</div>${f.typical && f.typical > f.price ? `<div class="was">${money(f.typical)}</div>` : ""}</div>
    </div>
    <div>${badge}</div>
    <div class="meta">${niceDate(f.depart)} to ${niceDate(f.ret)} &middot; ${nights} nights<br>
      ${[who, how].filter(Boolean).join(", ") || "Round trip"}${mineLine(f)}
      ${f.rangeLow && f.rangeHigh ? `<br>Usually ${money(f.rangeLow)} to ${money(f.rangeHigh)}` : ""}</div>
    ${f.avg && f.checked > 1 ? `<div class="avgline"><span>Average of ${f.checked} dates checked</span><b>${money(f.avg)}</b>${f.avg > f.price ? `<span class="save">${money(f.avg - f.price)} less</span>` : ""}</div>` : ""}
    <div class="go">Price history and all dates &rsaquo;</div>
  </a>`;
}
