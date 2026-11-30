// The fares board: best current fare per route, from the latest price check.
import { CITY, MIN_SAVINGS, SALE_DROP, airlineName, regionOf } from "./data.js";
import { esc, money, niceDate } from "./ui.js";

export function flightsUrl(o, d, dep, ret) {
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(`Flights from ${o} to ${d} on ${dep} through ${ret}`)}`;
}

// Rows from the most recent check (a run takes a few minutes, so take a window)
export async function latestRows(env) {
  const last = await env.DB.prepare("SELECT MAX(checked_at) AS t FROM prices").first();
  if (!last?.t) return { rows: [], checkedAt: null };
  const { results } = await env.DB.prepare(
    // Each route's own latest check (its dates are all searched within a minute or two),
    // so two runs close together never get counted twice
    `SELECT p.origin, p.destination, p.cabin, p.depart_date, p.return_date, p.price, p.typical, p.range_low,
            p.range_high, p.airline, p.stops, p.airline_prices
     FROM prices p
     JOIN (SELECT origin, destination, cabin, MAX(checked_at) AS m FROM prices
           WHERE checked_at >= datetime(?, '-12 hours') GROUP BY origin, destination, cabin) x
       ON x.origin = p.origin AND x.destination = p.destination AND x.cabin = p.cabin
     WHERE p.checked_at >= datetime(?, '-12 hours') AND p.checked_at >= datetime(x.m, '-20 minutes')`
  ).bind(last.t, last.t).all();
  return { rows: results, checkedAt: last.t };
}

/**
 * Best fare per route.
 * airlines: codes to filter by ([] = any). mode 'prefer' falls back to any airline
 * on a route where none of them show up; 'only' drops that route.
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
  const out = [];
  for (const [, list] of byRoute) {
    let cands = list.map((r) => fareFor(r, airlines)).filter(Boolean);
    let fellBack = false;
    if (!cands.length && airlines.length && mode !== "only") {
      cands = list.map((r) => fareFor(r, [])).filter(Boolean);
      fellBack = true;
    }
    if (!cands.length) continue;
    cands.sort((a, b) => (b.pct ?? -999) - (a.pct ?? -999) || a.price - b.price);
    const best = cands[0];
    best.fellBack = fellBack;
    best.saleDates = cands.filter((c) => c.sale).length;
    best.checked = cands.length;
    best.avg = Math.round(cands.reduce((t, c) => t + c.price, 0) / cands.length);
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
      ${[who, how].filter(Boolean).join(", ") || "Round trip"}${f.fellBack ? " (your airlines don't fly this one)" : ""}
      ${f.rangeLow && f.rangeHigh ? `<br>Usually ${money(f.rangeLow)} to ${money(f.rangeHigh)}` : ""}</div>
    ${f.avg && f.checked > 1 ? `<div class="avgline"><span>Average of ${f.checked} dates checked</span><b>${money(f.avg)}</b>${f.avg > f.price ? `<span class="save">${money(f.avg - f.price)} less</span>` : ""}</div>` : ""}
    <div class="go">Price history and all dates &rsaquo;</div>
  </a>`;
}
