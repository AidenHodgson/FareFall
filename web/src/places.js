// Airport and destination pages.
//   /from/ATL   every deal from one airport, nearby airports, cheapest month by region, weekends
//   /to/LIS     cheapest way there from each home airport, the usual price, best month, weather
import { bestPerRoute, fareCard, latestRows, sortFares } from "./board.js";
import { CITY, NEARBY, REGIONS, regionOf } from "./data.js";
import { esc, money, page } from "./ui.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Rough coordinates for weather lookups (city level is plenty)
const COORDS = Object.fromEntries(`LHR 51.47 -0.45|DUB 53.42 -6.27|EDI 55.95 -3.37|CDG 49.01 2.55|AMS 52.31 4.76|FRA 50.04 8.56|MUC 48.35 11.79|BER 52.37 13.5|ZRH 47.46 8.55|FCO 41.8 12.25|MXP 45.63 8.72|VCE 45.5 12.35|BCN 41.3 2.08|MAD 40.47 -3.57|LIS 38.77 -9.13|ATH 37.94 23.94|IST 41.26 28.74|CPH 55.62 12.65|KEF 63.98 -22.6|PRG 50.1 14.26|VIE 48.11 16.57|BRU 50.9 4.48|NCE 43.66 7.22|NAP 40.88 14.29|OPO 41.24 -8.68|SVQ 37.42 -5.9|DBV 42.56 18.27|SPU 43.54 16.3|MRS 43.44 5.21|DXB 25.25 55.36|DOH 25.27 51.61|TLV 32.01 34.89|CPT -33.97 18.6|NRT 35.77 140.39|HND 35.55 139.78|KIX 34.43 135.24|ICN 37.46 126.44|HKG 22.31 113.91|TPE 25.08 121.23|PVG 31.14 121.81|MNL 14.51 121.02|SGN 10.82 106.65|HAN 21.22 105.81|BKK 13.69 100.75|SIN 1.36 103.99|KUL 2.75 101.71|DPS -8.75 115.17|DEL 28.56 77.1|BOM 19.09 72.87|SYD -33.95 151.18|AKL -37.01 174.79|YYZ 43.68 -79.63|YUL 45.47 -73.74|YVR 49.19 -123.18|YYC 51.13 -114.01|CUN 21.04 -86.87|MEX 19.44 -99.07|SJO 9.99 -84.2|LIR 10.59 -85.54|NAS 25.04 -77.47|MBJ 18.5 -77.91|PUJ 18.57 -68.36|AUA 12.5 -70.02|SJU 18.44 -66.0|BOG 4.7 -74.15|LIM -12.02 -77.11|GRU -23.43 -46.47|EZE -34.82 -58.54|HNL 21.32 -157.92|OGG 20.9 -156.43|LAX 33.94 -118.41|SFO 37.62 -122.38|SEA 47.45 -122.31|LAS 36.08 -115.15|DEN 39.86 -104.67|BOS 42.36 -71.01|JFK 40.64 -73.78|LGA 40.78 -73.87|MIA 25.79 -80.29|SAN 32.73 -117.19|ORD 41.98 -87.9|DFW 32.9 -97.04|MSY 29.99 -90.26|CHS 32.9 -80.04|AUS 30.19 -97.67|DCA 38.85 -77.04|SAV 32.13 -81.2|TPA 27.98 -82.53|BNA 36.12 -86.68|ATL 33.64 -84.43|MCO 28.43 -81.31|PHX 33.43 -112.01|ANC 61.17 -149.99`
  .split("|").map((x) => { const [c, a, b] = x.split(" "); return [c, [Number(a), Number(b)]]; }));

// ---------- /from/ATL ----------

export async function airportPage(env, url, me, origin) {
  const { rows, checkedAt } = await latestRows(env);
  let fares = bestPerRoute(rows.filter((r) => r.origin === origin));
  if (!fares.length) {
    return page("Airport not found", `<h1>No fares from ${esc(CITY[origin] || origin)} yet</h1><p class="lede">FareFall checks routes people watch. <a href="/#signup">Sign up</a> with this as your home airport and it starts right away.</p>`, { status: 404, me });
  }
  const region = url.searchParams.get("region") || "all";
  const counts = Object.fromEntries(REGIONS.map(([r]) => [r, 0]));
  for (const f of fares) { counts.all++; counts[f.region]++; }
  const shown = sortFares(region === "all" ? fares : fares.filter((f) => f.region === region), "deal");
  const { results: months } = await env.DB.prepare(
    `SELECT destination, substr(depart_date, 1, 7) AS m, MIN(price) AS low FROM prices
     WHERE origin = ? AND cabin = 'ECONOMY' AND checked_at >= datetime('now', '-30 days') GROUP BY destination, m`).bind(origin).all();
  const byRegion = {};
  for (const r of months) {
    const g = regionOf(r.destination);
    ((byRegion[g] ||= {})[r.m] ||= []).push(r.low);
  }
  const monthRows = Object.entries(byRegion).filter(([, ms]) => Object.keys(ms).length >= 2).map(([g, ms]) => {
    const avg = Object.entries(ms).map(([m, l]) => [m, Math.round(l.reduce((a, b) => a + b, 0) / l.length)]).sort((a, b) => a[1] - b[1]);
    const name = (REGIONS.find(([k]) => k === g) || [g, g])[1];
    return `<div class="daterow"><div><b>${esc(name)}</b><div class="muted small">Cheapest month to leave, from the last 30 days of checks</div></div>
      <div style="text-align:right"><b>${monthLabel(avg[0][0])}</b><div class="small muted">about ${money(avg[0][1])}</div></div></div>`;
  }).join("");
  const near = (NEARBY[origin] || []).filter(([c]) => rows.some((r) => r.origin === c));
  const sales = fares.filter((f) => f.sale).length;
  const pills = REGIONS.filter(([r]) => r === "all" || counts[r]).map(([r, n]) =>
    `<a class="pill${r === region ? " on" : ""}" href="/from/${origin}${r === "all" ? "" : `?region=${r}`}">${n} <span class="muted">${counts[r]}</span></a>`).join("");
  const body = `
    <h1>Flights from ${esc(CITY[origin] || origin)}</h1>
    <div class="stat"><span>${fares.length} routes</span><span>${sales ? `<b style="color:var(--sale)">${sales} on sale</b>` : "No big sales right now"}</span>
      <a href="/calendar?from=${origin}">Calendar</a><a href="/weekends?from=${origin}">Weekends</a><a href="/anywhere?from=${origin}">Anywhere under a budget</a></div>
    <div class="pills">${pills}</div>
    <div class="fares">${shown.map((f) => fareCard(f)).join("")}</div>
    ${monthRows ? `<h2>Cheapest month by region</h2><div class="card dates">${monthRows}</div>` : ""}
    ${near.length ? `<h2>Nearby airports</h2><div class="row">${near.map(([c, h]) => `<a class="pill" href="/from/${c}">${esc(CITY[c] || c)} <span class="muted">${h} hr drive</span></a>`).join("")}</div>` : ""}`;
  return page(`Cheap flights from ${CITY[origin] || origin}: FareFall`, body, { me, wide: true, active: "fares",
    description: `The best current round-trip fares from ${CITY[origin] || origin}, compared to Google's typical price, plus the cheapest month to go.` });
}

function monthLabel(m) {
  const [y, mo] = m.split("-");
  return `${MONTHS[Number(mo) - 1]} ${y}`;
}

// ---------- /to/LIS ----------

export async function destinationPage(env, url, me, dest, ctx) {
  const { rows } = await latestRows(env);
  const fares = sortFares(bestPerRoute(rows.filter((r) => r.destination === dest)), "price");
  const { results: months } = await env.DB.prepare(
    `SELECT substr(depart_date, 6, 2) AS mo, MIN(price) AS low, AVG(typical) AS typ FROM prices
     WHERE destination = ? AND cabin = 'ECONOMY' AND checked_at >= datetime('now', '-60 days') GROUP BY mo ORDER BY mo`).bind(dest).all();
  if (!fares.length && !months.length) {
    return page("Not found", `<h1>No fares to ${esc(CITY[dest] || dest)} yet</h1><p class="lede"><a href="/fares">See every route</a>.</p>`, { status: 404, me });
  }
  const weather = await climate(dest, ctx);
  const bestMonth = [...months].sort((a, b) => a.low - b.low)[0];
  const typical = fares.find((f) => f.typical)?.typical;
  const name = CITY[dest] || dest;
  const body = `
    <h1>Flights to ${esc(name)}</h1>
    <div class="stat">${typical ? `<span>Usually about ${money(typical)} round trip</span>` : ""}${bestMonth ? `<span>Cheapest month to leave: <b>${MONTHS[Number(bestMonth.mo) - 1]}</b></span>` : ""}</div>
    ${fares.length ? `<h2>Cheapest from each airport</h2><div class="fares">${fares.map((f) => fareCard(f)).join("")}</div>` : ""}
    ${months.length >= 2 ? `<h2>Price by month you leave</h2><div class="card">${monthBars(months)}<p class="muted small" style="margin:8px 0 0">Lowest fare FareFall has seen for each departure month, any home airport, last 60 days of checks.</p></div>` : ""}
    ${weather ? `<h2>Weather by month</h2><div class="card">${weatherTable(weather)}<p class="muted small" style="margin:8px 0 0">Average daily high and rainy days per month over the last 3 years (Open-Meteo).</p></div>` : ""}
    ${me ? "" : `<div class="card" style="margin-top:22px;text-align:center"><b>Want an email when ${esc(name)} goes on sale?</b>
      <p class="muted small" style="margin:6px 0 12px">Free, and only for big sales.</p><a class="btn" href="/#signup">Get free alerts</a></div>`}`;
  return page(`Cheap flights to ${name}: FareFall`, body, { me, wide: true, active: "fares",
    description: `Cheap round trips to ${name}: best current fare from each airport, the cheapest month to go, and the weather by month.` });
}

function monthBars(months) {
  const max = Math.max(...months.map((m) => m.low));
  const min = Math.min(...months.map((m) => m.low));
  return `<div class="bars">${months.map((m) => `<div class="bar${m.low === min ? " low" : ""}"><span class="bv">${money(m.low)}</span>
    <i style="height:${Math.max(8, Math.round((m.low / max) * 100))}%"></i><span class="bl">${MONTHS[Number(m.mo) - 1]}</span></div>`).join("")}</div>`;
}

function weatherTable(w) {
  return `<div class="wx">${w.map((m, i) => `<div><span class="bl">${MONTHS[i]}</span><b>${Math.round(m.high)}&deg;</b><span class="small muted">${Math.round(m.rain)} rainy</span></div>`).join("")}</div>`;
}

// Monthly climate from Open-Meteo's free archive, cached for a month
async function climate(dest, ctx) {
  const c = COORDS[dest];
  if (!c) return null;
  const y = new Date().getUTCFullYear();
  const api = `https://archive-api.open-meteo.com/v1/archive?latitude=${c[0]}&longitude=${c[1]}&start_date=${y - 3}-01-01&end_date=${y - 1}-12-31&daily=temperature_2m_max,precipitation_sum&temperature_unit=fahrenheit&timezone=UTC`;
  const cache = caches.default;
  const key = new Request(`https://farefall-cache/climate/${dest}/${y}`);
  try {
    const hit = await cache.match(key);
    if (hit) return await hit.json();
    const r = await fetch(api, { cf: { cacheTtl: 2592000 } });
    if (!r.ok) return null;
    const d = await r.json();
    const sums = Array.from({ length: 12 }, () => ({ t: 0, n: 0, rainDays: 0 }));
    d.daily.time.forEach((t, i) => {
      const m = Number(t.slice(5, 7)) - 1;
      if (d.daily.temperature_2m_max[i] != null) { sums[m].t += d.daily.temperature_2m_max[i]; sums[m].n++; }
      if ((d.daily.precipitation_sum[i] || 0) >= 1) sums[m].rainDays++;
    });
    const out = sums.map((s) => ({ high: s.n ? s.t / s.n : 0, rain: s.rainDays / 3 }));
    const res = new Response(JSON.stringify(out), { headers: { "content-type": "application/json", "cache-control": "public, max-age=2592000" } });
    ctx?.waitUntil(cache.put(key, res.clone()));
    return out;
  } catch {
    return null;
  }
}
