// Trip finder: "I'm flexible on where. Here's the vibe, when, how long and my budget."
// Ranks every place in data/places.json by vibe, weather for those dates (climate table) and
// real prices FareFall already has. Places without a real price can be priced on request:
// that queues finder_jobs, starts the Trip finder workflow and emails the results.
//
//   GET  /finder              the questions (and results, since the form is a GET)
//   POST /finder/check        queue real searches for the top unpriced matches
//   fillClimate(env, n)       fetch monthly weather for places that don't have it yet
import PLACES_DATA from "../../data/places.json";
import { flightsUrl } from "./board.js";
import { CITY, DEFAULT_ORIGIN, SIGNUP_ORIGINS } from "./data.js";
import { dispatch } from "./github.js";
import { COORDS } from "./places.js";
import { SCHOOLS, SCHOOL_KEYS, addDays, breaksFor, isoToday } from "./schools.js";
import { esc, money, niceDate, page, redirect } from "./ui.js";

export const VIBES = PLACES_DATA.vibes;
export const FINDER_LENGTHS = { weekend: "A long weekend", short: "4 to 6 nights", week: "About a week", long: "10+ nights" };
const PLACES = PLACES_DATA.places;
const LENGTHS = { weekend: [2, 3, "A long weekend"], short: [4, 6, "4 to 6 nights"], week: [6, 9, "About a week"], long: [10, 16, "10+ nights"] };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// ---------- inputs ----------

export function readQuery(url, me) {
  const q = url.searchParams;
  const from = /^[A-Z]{3}$/.test((q.get("from") || "").toUpperCase()) ? q.get("from").toUpperCase() : DEFAULT_ORIGIN;
  const vibes = q.getAll("vibe").filter((v) => VIBES[v]);
  const len = LENGTHS[q.get("len")] ? q.get("len") : "week";
  const budget = Math.min(5000, Math.max(100, parseInt(q.get("budget"), 10) || 800));
  const when = q.get("when") || "";
  const today = isoToday();
  let start, end, label;
  const brk = when.match(/^b:([a-z-]+):([a-z0-9-]+)$/);
  if (brk && SCHOOLS[brk[1]]) {
    const b = SCHOOLS[brk[1]].breaks.find((x) => x.key === brk[2]);
    if (b) { start = addDays(b.start, -1); end = addDays(b.end, 1); label = `${SCHOOLS[brk[1]].name} ${b.name.toLowerCase()}`; }
  }
  const mo = when.match(/^m:(\d{4}-\d{2})$/);
  if (!start && mo) {
    start = `${mo[1]}-01`;
    const [y, m] = mo[1].split("-").map(Number);
    end = addDays(`${mo[1]}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`, LENGTHS[len][1]);
    label = `${MONTHS[m - 1]} ${y}`;
  }
  if (!start && when === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(q.get("start") || "") && /^\d{4}-\d{2}-\d{2}$/.test(q.get("end") || "") && q.get("end") > q.get("start")) {
    start = q.get("start"); end = q.get("end"); label = `${niceDate(start)} to ${niceDate(end)}`;
  }
  if (start && start < today) start = addDays(today, 3);
  return { from, vibes, len, budget, when, start, end, label, school: me?.school || "" };
}

// ---------- scoring ----------

function weatherFit(vibes, w) {
  if (!w) return { score: 0.5, note: "" };
  const { high, rain } = w;
  const fit = (lo, hi, soft) => (high >= lo && high <= hi ? 1 : Math.max(0, 1 - Math.min(Math.abs(high - lo), Math.abs(high - hi)) / soft));
  const per = { beach: fit(78, 92, 14), snow: high <= 40 ? 1 : Math.max(0, 1 - (high - 40) / 15), mountains: fit(50, 80, 15),
    city: fit(48, 85, 20), culture: fit(48, 85, 20), nightlife: 1 };
  let s = vibes.length ? vibes.reduce((a, v) => a + per[v], 0) / vibes.length : 0.5;
  if (rain > 12 && !vibes.includes("snow")) s -= 0.2;
  return { score: Math.max(0, s), note: `${Math.round(high)}&deg;F highs${rain >= 14 ? ", often rainy" : rain <= 6 ? ", mostly dry" : ""}` };
}

export async function findTrips(env, p) {
  const months = new Set();
  for (let d = p.start; d <= p.end; d = addDays(d, 7)) months.add(Number(d.slice(5, 7)));
  months.add(Number(p.end.slice(5, 7)));
  const [lo, hi] = LENGTHS[p.len];
  const marks = [...months].map(() => "?").join(",");
  const [{ results: real }, { results: rough }, { results: clim }] = await Promise.all([
    env.DB.prepare(
      `SELECT destination, depart_date, return_date, MIN(price) AS price, typical, airline FROM prices INDEXED BY idx_prices_origin
       WHERE origin = ? AND cabin = 'ECONOMY' AND checked_at >= datetime('now', '-3 days')
         AND depart_date >= ? AND return_date <= ? AND julianday(return_date) - julianday(depart_date) BETWEEN ? AND ?
       GROUP BY destination`).bind(p.from, p.start, p.end, lo - 1, hi + 2).all(),
    env.DB.prepare(
      `SELECT destination, MIN(price) AS price FROM explore WHERE origin = ? AND checked_at >= datetime('now', '-14 days')
       AND depart_date BETWEEN ? AND ? GROUP BY destination`).bind(p.from, addDays(p.start, -21), p.end).all(),
    env.DB.prepare(`SELECT destination, AVG(high) AS high, AVG(rain) AS rain FROM climate WHERE month IN (${marks}) GROUP BY destination`).bind(...months).all(),
  ]);
  const realBy = Object.fromEntries(real.map((r) => [r.destination, r]));
  const roughBy = Object.fromEntries(rough.map((r) => [r.destination, r.price]));
  const climBy = Object.fromEntries(clim.map((r) => [r.destination, r]));
  const want = p.vibes.length ? p.vibes : Object.keys(VIBES);
  const out = [];
  for (const [code, place] of Object.entries(PLACES)) {
    if (code === p.from) continue;
    const match = place.vibes.filter((v) => want.includes(v));
    if (!match.length) continue;
    const vibeScore = match.length / Math.min(want.length, 3);
    const w = weatherFit(match, climBy[code]);
    const r = realBy[code];
    let priceScore, status;
    if (r) {
      if (r.price > p.budget * 1.15) continue;
      priceScore = r.price <= p.budget ? 1 - (r.price / p.budget) * 0.6 : 0.15;
      status = "real";
    } else if (roughBy[code]) {
      // Explore runs about a third under real round trips, so scale it up before comparing
      if (roughBy[code] * 1.4 > p.budget * 1.3) continue;
      priceScore = 0.45;
      status = "rough";
    } else {
      priceScore = 0.35;
      status = "none";
    }
    out.push({ code, match, real: r, rough: roughBy[code], weather: w, status,
      score: 0.3 * Math.min(1, vibeScore) + 0.4 * w.score + 0.3 * priceScore });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 18);
}

// ---------- page ----------

export async function finderPage(env, url, me) {
  const p = readQuery(url, me);
  const today = isoToday();
  const monthsAhead = Array.from({ length: 11 }, (_, i) => { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() + i); return d.toISOString().slice(0, 7); });
  const breakOpts = SCHOOL_KEYS.flatMap((k) => breaksFor(k, today).map((b) => [`b:${k}:${b.key}`, `${SCHOOLS[k].name} ${b.name.toLowerCase()} (${niceDate(b.start)})`]));
  const orderedBreaks = p.school ? [...breakOpts.filter(([v]) => v.startsWith(`b:${p.school}:`)), ...breakOpts.filter(([v]) => !v.startsWith(`b:${p.school}:`))] : breakOpts;
  const sent = url.searchParams.get("queued");
  const form = `
    <form method="get" action="/finder" class="glass panel stack finder">
      <div><b>What's the vibe?</b> <span class="muted small">Pick any</span>
        <div class="chips">${Object.entries(VIBES).map(([k, n]) => `<label class="chip"><input type="checkbox" name="vibe" value="${k}"${p.vibes.includes(k) ? " checked" : ""}><span>${esc(n)}</span></label>`).join("")}</div></div>
      <div class="row">
        <label>When
          <select name="when" onchange="document.getElementById('custom').style.display=this.value==='custom'?'flex':'none'">
            <option value="">Pick a month or break</option>
            <optgroup label="Months">${monthsAhead.map((m) => `<option value="m:${m}"${p.when === `m:${m}` ? " selected" : ""}>${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}</option>`).join("")}</optgroup>
            <optgroup label="School breaks">${orderedBreaks.map(([v, n]) => `<option value="${v}"${p.when === v ? " selected" : ""}>${esc(n)}</option>`).join("")}</optgroup>
            <option value="custom"${p.when === "custom" ? " selected" : ""}>Exact dates...</option>
          </select></label>
        <label>How long <select name="len">${Object.entries(LENGTHS).map(([k, v]) => `<option value="${k}"${k === p.len ? " selected" : ""}>${v[2]}</option>`).join("")}</select></label>
      </div>
      <div class="row" id="custom" style="display:${p.when === "custom" ? "flex" : "none"}">
        <label>Earliest leave <input type="date" name="start" min="${today}" value="${esc(url.searchParams.get("start") || "")}"></label>
        <label>Latest return <input type="date" name="end" min="${today}" value="${esc(url.searchParams.get("end") || "")}"></label>
      </div>
      <div class="row">
        <label>From <select name="from">${[...new Set([...SIGNUP_ORIGINS, p.from])].sort((a, b) => (CITY[a] || a).localeCompare(CITY[b] || b)).map((c) => `<option value="${c}"${c === p.from ? " selected" : ""}>${esc(CITY[c] || c)}</option>`).join("")}</select></label>
        <label>Budget, round trip <input type="number" name="budget" min="100" max="5000" step="50" value="${p.budget}"></label>
      </div>
      <button class="big">Find trips</button>
    </form>`;

  let results = "";
  if (p.start) {
    const list = await findTrips(env, p);
    const unpriced = list.filter((x) => x.status !== "real").slice(0, 8);
    results = `
      <h2 style="margin-top:0">Best matches for ${esc(p.label)}</h2>
      <p class="muted small" style="margin-top:-4px">Ranked by vibe, typical weather for those dates and price. Green prices are real round trips from the last 3 days.</p>
      ${list.length ? `<div class="stack">${list.map((x) => {
        const name = CITY[x.code] || x.code;
        const price = x.status === "real"
          ? `<b class="salecolor">${money(x.real.price)}</b><div class="small muted">${niceDate(x.real.depart_date)} to ${niceDate(x.real.return_date)}</div>`
          : x.status === "rough" ? `<b class="muted">about ${money(Math.round(x.rough * 1.4 / 10) * 10)}</b><div class="small muted">rough, not checked</div>`
          : `<span class="small muted">Not priced yet</span>`;
        const link = x.status === "real" ? `/r/${p.from}-${x.code}` : flightsUrl(p.from, x.code, p.start, addDays(p.start, LENGTHS[p.len][0] + 2));
        return `<a class="card row between nowrap" style="margin:0;text-decoration:none;color:var(--ink)" href="${link}"${x.status === "real" ? "" : ' target="_blank" rel="noopener"'}>
          <div><b>${esc(name)}</b> <span class="muted small">${x.match.map((v) => esc(VIBES[v].split(" ")[0])).join(", ")}</span>
            ${x.weather.note ? `<div class="small muted">${x.weather.note}</div>` : ""}</div>
          <div style="text-align:right;min-width:96px">${price}</div></a>`;
      }).join("")}</div>` : `<div class="card empty muted">Nothing matched. Try another vibe, a bigger budget or different dates.</div>`}
      ${unpriced.length ? `<form method="post" action="/finder/check" class="card stack" style="margin-top:16px">
        <b>Get real prices for ${unpriced.length} of these</b>
        <p class="muted small" style="margin:0">Seatdip searches Google Flights for ${unpriced.map((x) => esc(CITY[x.code] || x.code)).join(", ")} on your dates and emails you the results, usually within a few minutes.</p>
        ${Object.entries({ from: p.from, when: p.when, len: p.len, budget: p.budget, start: url.searchParams.get("start") || "", end: url.searchParams.get("end") || "" })
          .map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join("")}
        ${p.vibes.map((v) => `<input type="hidden" name="vibe" value="${v}">`).join("")}
        ${unpriced.map((x) => `<input type="hidden" name="dest" value="${x.code}">`).join("")}
        ${me ? `<button>Price these and email me</button>` : `<div class="row"><label>First name <input name="name" maxlength="40" required></label><label>Email <input name="email" type="email" required maxlength="120"></label></div>
          <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true"><button>Price these and email me</button>`}
      </form>` : ""}`;
  }
  const how = `<section class="glass panel"><h2>How it picks</h2><p class="small" style="margin:0;color:#c7d3d9;line-height:1.6">Places are tagged by vibe, with typical weather for your dates from past years. Green prices are real round trips Seatdip checked in the last 3 days. Anything not priced yet can be checked for you and emailed.</p></section>
    <section class="glass panel"><h2>Good to know</h2><div class="li"><span>School needed?</span><b>No, pick any dates</b></div><div class="li"><span>Results by email</span><b>Usually a few minutes</b></div><div class="li"><span>Places</span><b>${Object.keys(PLACES).length}</b></div></section>`;
  const body = `
    ${sent ? `<div class="note">Searching now. Results usually land in your inbox within a few minutes.</div>` : ""}
    <section class="glass panel" style="border-radius:26px;padding:18px 24px;margin-bottom:16px"><div class="small muted">Trip finder &middot; for when you know the feel, not the place</div>
      <h1 style="font-size:24px;margin:4px 0 0">Tell Seatdip the kind of trip you want and when, and it ranks every place that fits by weather and real prices.</h1></section>
    <div class="dash">
      <aside class="daside" style="max-width:440px">${form}</aside>
      <div class="dmain">${results ? `<section class="glass panel">${results}</section>` : how}</div>
    </div>`;
  return page("Trip finder: Seatdip", body, { me, wide: true, active: "finder", description: "Flexible on where you go? Pick a vibe, dates and budget and find the trips that fit." });
}

export async function finderCheck(request, env, ctx, me, form) {
  if (form.get("website")) return redirect("/finder");
  const q = new URLSearchParams();
  for (const k of ["from", "when", "len", "budget", "start", "end"]) if (form.get(k)) q.set(k, form.get(k));
  for (const v of form.getAll("vibe")) q.append("vibe", v);
  const p = readQuery(new URL(`https://x/finder?${q}`), me);
  if (!p.start) return redirect(`/finder?${q}`);
  const email = me ? null : String(form.get("email") || "").trim().toLowerCase().slice(0, 120);
  if (!me && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return redirect(`/finder?${q}`);
  // Light abuse limits: 3 searches per email or account per day, 40 overall
  const who = me ? me.id : email;
  const lim = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM finder_searches WHERE (user_id = ? OR email = ?) AND created_at >= datetime('now', '-1 day')) AS mine,
            (SELECT COUNT(*) FROM finder_searches WHERE created_at >= datetime('now', '-1 day')) AS all_`).bind(me?.id || -1, me ? "" : who).first();
  if (lim.mine >= 3 || lim.all_ >= 40) return redirect(`/finder?${q}`);
  const user = me ? await env.DB.prepare("SELECT name, email FROM users WHERE id = ?").bind(me.id).first() : null;
  const dests = [...new Set(form.getAll("dest").map(String).filter((d) => PLACES[d]))].slice(0, 8);
  const [lo, hi] = LENGTHS[p.len];
  const nights = Math.round((lo + hi) / 2);
  // Two leave dates per place: the start of the window and a week later (if it still fits)
  const leaves = [p.start, addDays(p.start, 7)].filter((d) => addDays(d, nights) <= p.end);
  if (!leaves.length) leaves.push(p.start);
  const r = await env.DB.prepare("INSERT INTO finder_searches (user_id, email, name, params) VALUES (?, ?, ?, ?)")
    .bind(me?.id || null, user?.email || email, user?.name || String(form.get("name") || "there").slice(0, 40),
      JSON.stringify({ from: p.from, vibes: p.vibes, start: p.start, end: p.end, len: p.len, budget: p.budget, label: p.label })).run();
  const sid = r.meta.last_row_id;
  await env.DB.batch(dests.flatMap((d) => leaves.map((dep) =>
    env.DB.prepare("INSERT INTO finder_jobs (search_id, origin, destination, depart_date, nights) VALUES (?, ?, ?, ?, ?)").bind(sid, p.from, d, dep, nights))));
  ctx.waitUntil(dispatch(env, "finder.yml").then((x) => x.ok || console.log("finder dispatch failed", x.error)));
  q.set("queued", "1");
  return redirect(`/finder?${q}`);
}

// ---------- climate ----------

// Fills the climate table a few places at a time (Open-Meteo archive, last full year; their free
// tier limits heavy requests, so the hourly cron fills 10 at a time).
export async function fillClimate(env, limit = 8) {
  const { results } = await env.DB.prepare("SELECT DISTINCT destination FROM climate").all();
  const have = new Set(results.map((r) => r.destination));
  const todo = Object.keys(PLACES).filter((c) => !have.has(c) && COORDS[c]).slice(0, limit);
  const y = new Date().getUTCFullYear();
  let filled = 0;
  for (const code of todo) {
    const [lat, lon] = COORDS[code];
    try {
      const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${y - 1}-01-01&end_date=${y - 1}-12-31&daily=temperature_2m_max,precipitation_sum&temperature_unit=fahrenheit&timezone=UTC`);
      if (!r.ok) { console.log("climate", code, r.status, (await r.text()).slice(0, 120)); break; }
      const d = await r.json();
      const sums = Array.from({ length: 12 }, () => ({ t: 0, n: 0, rain: 0 }));
      d.daily.time.forEach((t, i) => {
        const m = Number(t.slice(5, 7)) - 1;
        if (d.daily.temperature_2m_max[i] != null) { sums[m].t += d.daily.temperature_2m_max[i]; sums[m].n++; }
        if ((d.daily.precipitation_sum[i] || 0) >= 1) sums[m].rain++;
      });
      await env.DB.batch(sums.map((s, i) => env.DB.prepare("INSERT OR REPLACE INTO climate (destination, month, high, rain) VALUES (?, ?, ?, ?)")
        .bind(code, i + 1, s.n ? s.t / s.n : 0, s.rain)));
      filled++;
    } catch (e) {
      console.log("climate failed", code, String(e));
    }
  }
  return { filled, left: Object.keys(PLACES).length - have.size - filled };
}
