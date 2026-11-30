// A person's pages. Their private link is their login: /u/<token>/...
//   /u/<token>           home: what Seatdip looks for, sales you got, your best fares
//   /u/<token>/fares     best current fare on each of your routes
//   /u/<token>/routes    add, edit and remove routes, route packs
//   /u/<token>/settings  alerts, check-in email, airlines, sign out on this device

import { bestPerRoute, fareCard, latestRows, sortFares } from "./board.js";
import {
  AIRLINES, AIRLINE_CODES, AIRPORTS, CABINS, CABIN_NAMES, CITY, DEFAULT_ORIGIN, DEFAULT_ROUTES,
  MAX_ROUTES, NEARBY, NEARBY_SAVINGS, PACKS, REGIONS, SIGNUP_ORIGINS, airlineName, regionOf,
} from "./data.js";
import { HOLIDAYS, SCHOOLS, addDays, breaksFor, isoToday, schoolSelect } from "./schools.js";
import { VIBES } from "./finder.js";
import { ago, chatOn, esc, money, niceDate, page } from "./ui.js";

function subnav(base, on) {
  const tabs = [["home", base, "Home"], ["fares", `${base}/fares`, "Fares"], ["routes", `${base}/routes`, "Routes"], ["trips", `${base}/trips`, "Trips"], ["settings", `${base}/settings`, "Settings"]];
  return `<div class="subnav">${tabs.map(([k, h, n]) => `<a href="${h}" class="${k === on ? "on" : ""}">${n}</a>`).join("")}</div>`;
}

function shell(user, base, on, title, body, msg, wide = false) {
  return page(title, `${msg ? `<div class="note">${esc(msg)}</div>` : ""}${body}`,
    { me: user, active: `you-${on}`, wide: wide || on === "fares" });
}

function airlineSummary(user) {
  const wanted = (user.airlines || "").split(",").filter(Boolean);
  if (!wanted.length) return "Any airline";
  return `${wanted.map(airlineName).join(", ")}${user.airline_mode === "only" ? " only" : ", others where they don't fly"}`;
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const short = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const cityOf = (c) => esc(CITY[c] || c);

export async function accountHome(env, user, base, msg) {
  const { watches, fares, checkedAt } = await loadUser(env, user);
  const active = watches.filter((w) => w.active);
  const homes = {};
  for (const w of active) homes[w.origin] = (homes[w.origin] || 0) + 1;
  const home = Object.entries(homes).sort((a, b) => b[1] - a[1])[0]?.[0] || DEFAULT_ORIGIN;
  const today = isoToday();
  const [{ results: weekends }, { results: rows }] = await Promise.all([
    env.DB.prepare(`SELECT destination, depart_date, MIN(price) AS price, typical FROM weekend_prices
      WHERE origin = ? AND checked_at >= datetime('now', '-3 days') AND depart_date >= ? GROUP BY destination, depart_date ORDER BY price LIMIT 5`).bind(home, today).all(),
    env.DB.prepare(`SELECT destination, depart_date, MIN(price) AS price FROM prices WHERE origin = ? AND checked_at >= datetime('now', '-2 days')
      AND depart_date >= ? GROUP BY destination, depart_date`).bind(home, today).all(),
  ]);
  const mine = new Set(active.map((w) => w.destination));
  const sales = sortFares(fares.filter((f) => f.sale), "deal");
  const top = (sales.length ? sales : sortFares(fares, "deal")).slice(0, 3);
  const lead = sales[0];
  const hr = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/New_York" }));
  const hi = hr < 12 ? "Morning" : hr < 18 ? "Afternoon" : "Evening";
  const headline = lead
    ? `${hi}, ${esc(user.name)}. ${sales.length} of your routes ${sales.length === 1 ? "is" : "are"} on sale. ${cityOf(lead.destination)} is the one to look at: ${money(lead.price)}, which is ${money(lead.typical - lead.price)} under normal.`
    : `${hi}, ${esc(user.name)}. No big sales on your routes right now.${top[0] ? ` The closest is ${cityOf(top[0].destination)} at ${money(top[0].price)}.` : " Prices show up after the next check."}`;

  // Worth knowing: routes that get a lot cheaper on other dates
  const byDest = {};
  for (const r of rows) if (mine.has(r.destination) && (!byDest[r.destination] || r.price < byDest[r.destination].price)) byDest[r.destination] = r;
  const tips = fares.map((f) => ({ f, low: byDest[f.destination] })).filter((x) => x.low && x.f.price - x.low.price >= 40 && x.low.depart_date.slice(0, 7) !== x.f.depart.slice(0, 7))
    .sort((a, b) => (b.f.price - b.low.price) - (a.f.price - a.low.price)).slice(0, 3)
    .map(({ f, low }) => `${cityOf(f.destination)} drops to <b>${money(low.price)}</b> if you leave ${short(low.depart_date)} instead of ${short(f.depart)}.`);

  // Coming up: school breaks, holidays, next check-in
  const coming = [];
  if (user.school && SCHOOLS[user.school]) for (const b of breaksFor(user.school).slice(0, 2)) coming.push([b.start, `<b>${esc(b.name)}</b> <span class="muted">${short(b.start)} to ${short(b.end)}</span>`]);
  for (const [d, n] of Object.entries(HOLIDAYS)) if (d >= today && coming.length < 4) coming.push([d, `<b>${esc(n)}</b> <span class="muted">${DOW[new Date(d + "T12:00:00Z").getUTCDay()]}, ${short(d)}</span>`]);
  coming.sort((a, b) => a[0].localeCompare(b[0]));
  const days = (d) => Math.round((new Date(d + "T12:00:00Z") - new Date(today + "T12:00:00Z")) / 86400000);

  // Cheapest days to leave (your routes, next 4 months)
  const byDay = {};
  for (const r of rows) if (mine.has(r.destination) && r.depart_date <= addDays(today, 120) && (!byDay[r.depart_date] || r.price < byDay[r.depart_date].price)) byDay[r.depart_date] = r;
  const seen = new Set(), cheapDays = [];
  for (const r of rows.filter((r) => mine.has(r.destination) && r.depart_date <= addDays(today, 120)).sort((a, b) => a.price - b.price)) {
    if (seen.has(r.destination) || cheapDays.some((c) => c.depart_date === r.depart_date)) continue;
    seen.add(r.destination); cheapDays.push(r); if (cheapDays.length === 3) break;
  }

  const li = (l, r) => `<div class="li"><span>${l}</span><span style="white-space:nowrap">${r}</span></div>`;
  const { results: sent } = await env.DB.prepare(
    `SELECT w.origin, w.destination, a.price, a.depart_date, a.return_date, a.sent_at FROM alerts a
     JOIN watches w ON w.id = a.watch_id WHERE w.user_id = ? ORDER BY a.sent_at DESC LIMIT 6`).bind(user.id).all();
  const saleCard = (f) => `<a class="sale3 glass" href="/r/${f.origin}-${f.destination}">
      <div class="row between small muted nowrap"><span>${f.origin} &rarr; ${f.destination}</span>${f.pct > 0 ? `<b class="salecolor">${f.pct}% under</b>` : ""}</div>
      <div class="c">${cityOf(f.destination)}</div>
      <div class="row nowrap" style="gap:8px;align-items:baseline"><span class="p${f.sale ? " salecolor" : ""}">${money(f.price)}</span>${f.typical > f.price ? `<s class="muted small">${money(f.typical)}</s>` : ""}</div>
      <div class="small" style="color:#c7d3d9">${short(f.depart)} to ${short(f.ret)}${f.carrier.length ? ` &middot; ${esc(airlineName(f.carrier[0]))}` : ""}</div></a>`;
  const nearby = (user.nearby || "").split(",").filter(Boolean);
  const body = `
  <div class="dash">
    <div class="dmain">
      <section class="glass hero-card">
        <div class="small muted">${new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "America/New_York" })} &middot; checked ${ago(checkedAt)}</div>
        <h1 class="say">${headline}</h1>
      </section>
      <section>
        <div class="row between" style="margin:0 4px 10px"><h2 style="margin:0">${sales.length ? "Best sales right now" : "Closest to a sale"}</h2><a class="small" href="${base}/fares"><b>See all ${fares.length} fares &rsaquo;</b></a></div>
        ${top.length ? `<div class="grid3">${top.map(saleCard).join("")}</div>` : `<div class="card muted">Fares show up after the next check.</div>`}
      </section>
      <div class="grid3">
        <section class="glass panel"><div class="row between"><h2>This weekend and later</h2><a class="small" href="/weekends">All &rsaquo;</a></div>
          <div class="small muted" style="margin-bottom:4px">Leave Friday, back Sunday</div>
          ${weekends.length ? weekends.map((w) => li(`<b>${cityOf(w.destination)}</b> <span class="muted">${short(w.depart_date)}</span>`, `<b>${money(w.price)}</b>`)).join("") : `<div class="muted small">Weekend prices fill in over the next few checks.</div>`}</section>
        <section class="glass panel"><h2>Worth knowing</h2>
          ${tips.length ? tips.map((t) => `<div class="li" style="display:block">${t}</div>`).join("") : `<div class="li" style="display:block">Your routes are priced about the same on every date right now.</div>`}</section>
        <section class="glass panel"><div class="row between"><h2>Trip finder</h2><a class="small" href="/finder">Open &rsaquo;</a></div>
          <div class="small muted" style="margin-bottom:8px">Know the feel, not the place? Pick a vibe and dates.</div>
          <div class="row" style="gap:6px">${["beach", "mountains", "city", "snow"].filter((v) => VIBES[v]).map((v) => `<a class="pill" href="/finder?vibe=${v}">${esc(VIBES[v])}</a>`).join("")}</div></section>
      </div>
    </div>
    <aside class="daside">
      <section class="glass panel">
        <div class="row nowrap" style="gap:12px"><span class="av" style="width:42px;height:42px">${esc((user.name || "?")[0].toUpperCase())}</span><div><b>${esc(user.name)}</b><div class="small ${user.active ? "salecolor" : "muted"}">${user.active ? "Alerts on" : "Alerts paused"}</div></div><a class="small" style="margin-left:auto" href="${base}/settings">Edit</a></div>
        <div style="margin-top:10px">${li(`<span class="muted">Home airport</span>`, `<b>${cityOf(home)} (${home})</b>`)}${li(`<span class="muted">Routes watched</span>`, `<b><a href="${base}/routes">${active.length}</a></b>`)}
        ${nearby.length ? li(`<span class="muted">Also checks</span>`, `<b>${nearby.join(", ")}</b>`) : ""}${li(`<span class="muted">Airlines</span>`, `<b>${esc(airlineSummary(user).split(",")[0])}</b>`)}${user.digest ? li(`<span class="muted">Check-ins</span>`, `<b>Sun and Wed, 10 AM</b>`) : ""}</div>
      </section>
      <section class="glass panel"><h2>Coming up</h2>
        ${coming.length ? coming.slice(0, 4).map(([d, t]) => li(t, `<span class="muted small">${days(d) <= 0 ? "now" : `in ${days(d)} days`}</span>`)).join("") : `<div class="muted small">Add your school in Settings to see your breaks here.</div>`}</section>
      <section class="glass panel"><div class="row between"><h2>Cheapest days to leave</h2><a class="small" href="/calendar">Calendar &rsaquo;</a></div>
        ${cheapDays.length ? cheapDays.map((r) => li(`<b>${DOW[new Date(r.depart_date + "T12:00:00Z").getUTCDay()]}, ${short(r.depart_date)}</b> <span class="muted">${cityOf(r.destination)}</span>`, `<b>${money(r.price)}</b>`)).join("") : `<div class="muted small">Shows up after the next check.</div>`}</section>
    </aside>
  </div>
  ${chatOn() ? `<section class="glass chatbar">
    <div class="row between"><div class="row nowrap" style="gap:8px"><span class="orb"></span><b>Ask Seatdip</b></div><span class="small muted">It only quotes prices Seatdip has checked.</span></div>
    <div id="log" class="chatlog"></div>
    <form id="ask" class="askrow"><input id="q" autocomplete="off" placeholder="Try: somewhere warm in March under $500" maxlength="500" required><button>Ask</button></form>
    <script>(function(){var hist=[],log=document.getElementById("log"),f=document.getElementById("ask"),q=document.getElementById("q");
    function add(t,c){var d=document.createElement("div");d.className="msg "+c;d.textContent=t;log.appendChild(d);return d}
    f.onsubmit=function(e){e.preventDefault();var t=q.value.trim();if(!t)return;q.value="";add(t,"me");hist.push({role:"user",content:t});
      var w=add("Looking...","bot wait");fetch("/api/chat",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({messages:hist.slice(-12)})})
      .then(function(r){return r.json()}).then(function(j){w.remove();var a=j.reply||j.error||"Something went wrong.";add(a,"bot");hist.push({role:"assistant",content:a})})
      .catch(function(){w.remove();add("Couldn't reach Seatdip. Try again.","bot")})}})();</script>
  </section>` : ""}
  <section class="glass panel" style="margin-top:16px"><div class="row between"><h2>Sale emails you've gotten</h2><a class="small" href="${base}/routes">Alerts &rsaquo;</a></div>
    ${sent.length ? `<div class="grid3" style="gap:0 24px">${sent.map((a) => `<a class="li" style="text-decoration:none;color:inherit" href="/r/${a.origin}-${a.destination}"><span><b>${cityOf(a.destination)}</b> <span class="muted small">${short(a.depart_date)} to ${short(a.return_date)} &middot; ${ago(a.sent_at)}</span></span><b>${money(a.price)}</b></a>`).join("")}</div>`
      : `<div class="muted small">None yet. Big sales don't happen every day, so quiet is normal.</div>`}</section>`;
  return shell(user, base, "home", "Your Seatdip", body, msg, true);
}

export async function accountFares(env, user, base, url, msg) {
  const { fares, checkedAt } = await loadUser(env, user);
  const sort = url.searchParams.get("sort") === "price" ? "price" : "deal";
  const region = url.searchParams.get("region") || "all";
  const counts = Object.fromEntries(REGIONS.map(([r]) => [r, 0]));
  for (const f of fares) { counts.all++; counts[f.region]++; }
  const shown = sortFares(region === "all" ? fares : fares.filter((f) => f.region === region), sort);
  const pills = REGIONS.filter(([r]) => r === "all" || counts[r])
    .map(([r, n]) => `<a class="pill${r === region ? " on" : ""}" href="${base}/fares?region=${r}&sort=${sort}">${n} <span class="muted">${counts[r]}</span></a>`).join("");
  const body = `
    <h1>Your fares</h1>
    <p class="lede">The best current fare on each of your routes, using your airlines (${esc(airlineSummary(user))}).</p>
    <div class="stat"><span>Checked ${ago(checkedAt)}</span><span>${fares.filter((f) => f.sale).length} on sale</span></div>
    <div class="pills">${pills}</div>
    <div class="filters"><a class="pill${sort === "deal" ? " on" : ""}" href="${base}/fares?region=${region}">Biggest discount</a><a class="pill${sort === "price" ? " on" : ""}" href="${base}/fares?region=${region}&sort=price">Lowest price</a></div>
    ${shown.length ? `<div class="fares">${shown.map((f) => fareCard(f)).join("")}</div>` : `<div class="card empty muted">Nothing here yet.</div>`}`;
  return shell(user, base, "fares", "Your fares", body, msg);
}

export async function accountRoutes(env, user, base, msg) {
  const { watches, fares } = await loadUser(env, user);
  const lowBy = Object.fromEntries(fares.map((f) => [`${f.origin}-${f.destination}`, f]));
  const body = `
    <h1>Your routes <span class="muted" style="font-weight:500">${watches.length}</span></h1>
    <p class="lede">Tap a route to change its trip length, cabin, stops or how big a drop counts as a sale.</p>
    ${routesList(watches, base, lowBy)}

    <h2 id="add">Add routes</h2>
    <form method="post" action="${base}/add" class="card stack">
      <input type="hidden" name="back" value="routes">
      <div class="row">
        <label style="max-width:110px">From <input name="origin" list="airports" value="${esc(watches[0]?.origin || DEFAULT_ORIGIN)}" required maxlength="3" class="code"></label>
        <label>To <input name="destinations" list="airports" placeholder="FCO, LIS, ATH" required></label>
      </div>
      <p class="muted small" style="margin:-4px 0 0">Any 3-letter airport code works. Several at once is fine.</p>
      ${optionFields({ cabin: "ECONOMY", min_nights: 5, max_nights: 10, months_ahead: 6, drop_pct: 30, max_price: "" })}
      <button>Add</button>
    </form>

    <h2>Route packs</h2>
    <p class="muted small" style="margin-top:-4px">Add a whole set in one tap. Ones you already have are skipped. Up to ${MAX_ROUTES} routes.</p>
    <div class="stack">
      ${packCard(base, "starter", "Starter routes", `${DEFAULT_ROUTES.length} popular trips to Europe, Canada and Asia`, DEFAULT_ROUTES.map(([d]) => d), watches)}
      ${Object.entries(PACKS).map(([k, pk]) => packCard(base, k, pk.name, pk.blurb, pk.dests, watches)).join("")}
    </div>
    <datalist id="airports">${AIRPORTS.map(([c, n]) => `<option value="${c}">${n}</option>`).join("")}</datalist>`;
  return shell(user, base, "routes", "Your routes", body, msg);
}

export async function accountTrips(env, user, base, msg) {
  const [{ results: trips }, { results: budgets }, home] = await Promise.all([
    env.DB.prepare("SELECT * FROM bookings WHERE user_id = ? ORDER BY depart_date").bind(user.id).all(),
    env.DB.prepare("SELECT * FROM budget_watches WHERE user_id = ? ORDER BY id").bind(user.id).all(),
    env.DB.prepare("SELECT origin, COUNT(*) AS n FROM watches WHERE user_id = ? GROUP BY origin ORDER BY n DESC LIMIT 1").bind(user.id).first(),
  ]);
  const origin = home?.origin || DEFAULT_ORIGIN;
  const today = new Date().toISOString().slice(0, 10);
  const tripRow = (t) => {
    const diff = t.last_price != null ? t.price_paid - t.last_price : null;
    return `<div class="toggle"><div><b>${esc(CITY[t.origin] || t.origin)} to ${esc(CITY[t.destination] || t.destination)}</b>
      <div class="muted small">${niceDate(t.depart_date)} to ${niceDate(t.return_date)}${t.airline ? ` &middot; ${esc(airlineName(t.airline))}` : ""} &middot; paid ${money(t.price_paid)}</div>
      <div class="small ${diff > 0 ? "salecolor" : "muted"}">${t.last_price == null ? "First check within a few hours" : diff > 0 ? `Now ${money(t.last_price)}, ${money(diff)} less than you paid` : `Now ${money(t.last_price)}`}${t.last_checked ? ` &middot; checked ${ago(t.last_checked)}` : ""}</div></div>
      <form method="post" action="${base}/booking/${t.id}/delete"><input type="hidden" name="back" value="trips"><button class="ghost small">Remove</button></form></div>`;
  };
  const body = `
    <h1>Trips</h1>
    <h2>Booked trips</h2>
    <p class="muted small" style="margin-top:-4px">Already bought a ticket? Add it and Seatdip re-checks the price every few hours. If it drops, you get an email: many fares let you rebook and keep the difference as a credit.</p>
    <div class="card">${trips.filter((t) => t.return_date >= today).map(tripRow).join("") || `<p class="muted" style="margin:0">No trips yet.</p>`}</div>
    <form method="post" action="${base}/booking-add" class="card stack">
      <input type="hidden" name="back" value="trips">
      <div class="row">
        <label style="max-width:110px">From <input name="origin" value="${esc(origin)}" maxlength="3" required class="code" list="airports"></label>
        <label style="max-width:110px">To <input name="destination" maxlength="3" required class="code" list="airports"></label>
        <label>Airline <select name="airline"><option value="">Any</option>${AIRLINES.map(([c, n]) => `<option value="${c}">${n}</option>`).join("")}</select></label>
      </div>
      <div class="row">
        <label>Leave <input type="date" name="depart" min="${today}" required></label>
        <label>Return <input type="date" name="return" min="${today}" required></label>
      </div>
      <div class="row">
        <label>Price you paid <input type="number" name="paid" min="20" max="20000" required placeholder="642"></label>
        <label>Tell me if it drops by <select name="min_drop">${[25, 40, 75, 100, 150].map((n) => `<option value="${n}"${n === 40 ? " selected" : ""}>${money(n)}+</option>`).join("")}</select></label>
      </div>
      <button>Add trip</button>
    </form>

    <h2>Anywhere under a budget</h2>
    <p class="muted small" style="margin-top:-4px">Get an email when any place, not just your routes, drops under your budget. Explore leads get a real price check first.</p>
    <div class="card">${budgets.map((b) => `<div class="toggle"><div><b>Anywhere under ${money(b.max_price)}</b>
      <div class="muted small">From ${esc(CITY[b.origin] || b.origin)} &middot; ${b.region === "any" ? "any region" : esc((REGIONS.find(([k]) => k === b.region) || [0, b.region])[1])} &middot; next ${b.months_ahead} months</div></div>
      <div class="row nowrap"><a class="btn ghost small" href="/anywhere?from=${b.origin}&max=${b.max_price}${b.region !== "any" ? `&region=${b.region}` : ""}">See now</a>
      <form method="post" action="${base}/budget/${b.id}/delete"><input type="hidden" name="back" value="trips"><button class="ghost small">Remove</button></form></div></div>`).join("") || `<p class="muted" style="margin:0">None yet.</p>`}</div>
    <form method="post" action="${base}/budget-add" class="card stack">
      <input type="hidden" name="back" value="trips">
      <div class="row">
        <label style="max-width:110px">From <input name="origin" value="${esc(origin)}" maxlength="3" required class="code" list="airports"></label>
        <label>Under <input type="number" name="max" min="50" max="5000" step="25" value="400" required></label>
        <label>Where <select name="region"><option value="any">Anywhere</option>${REGIONS.filter(([r]) => r !== "all").map(([r, n]) => `<option value="${r}">${n}</option>`).join("")}</select></label>
      </div>
      <button>Add budget watch</button>
    </form>
    <datalist id="airports">${AIRPORTS.map(([c, n]) => `<option value="${c}">${n}</option>`).join("")}</datalist>`;
  return shell(user, base, "trips", "Trips", body, msg);
}

export async function accountSettings(env, user, base, msg) {
  const wanted = (user.airlines || "").split(",").filter(Boolean);
  const home = await env.DB.prepare(
    "SELECT origin, COUNT(*) AS n FROM watches WHERE user_id = ? GROUP BY origin ORDER BY n DESC LIMIT 1"
  ).bind(user.id).first();
  const cur = home?.origin || DEFAULT_ORIGIN;
  const options = [...new Set([...SIGNUP_ORIGINS, cur])].sort((a, b) => (CITY[a] || a).localeCompare(CITY[b] || b));
  const body = `
    <h1>Settings</h1>
    <h2>Home airport</h2>
    <form method="post" action="${base}/home" class="card stack">
      <input type="hidden" name="back" value="settings">
      <label>Fly from <select name="origin">${options.map((c) => `<option value="${c}"${c === cur ? " selected" : ""}>${esc(CITY[c] || c)} (${c})</option>`).join("")}</select></label>
      <p class="muted small" style="margin:0">Moves your ${home?.n || 0} routes from ${esc(CITY[cur] || cur)} to the new airport. Their settings stay the same.</p>
      <button>Change home airport</button>
    </form>
    <h2>Email</h2>
    <div class="card">
      <div class="toggle"><div><b>Sale emails ${user.active ? "on" : "paused"}</b><div class="muted small">To ${esc(user.email)}, only for big sales</div></div>
        <form method="post" action="${base}/alerts"><input type="hidden" name="back" value="settings"><button class="${user.active ? "ghost " : ""}small">${user.active ? "Pause" : "Turn on"}</button></form></div>
      <div class="toggle"><div><b>Check-in email ${user.digest ? "on" : "off"}</b><div class="muted small">Sunday and Wednesday at 10 AM: proof it's running and the closest fares</div></div>
        <form method="post" action="${base}/digest"><input type="hidden" name="back" value="settings"><button class="ghost small">${user.digest ? "Turn off" : "Turn on"}</button></form></div>
    </div>
    <h2 id="school">School breaks</h2>
    <form method="post" action="${base}/school" class="card stack">
      <input type="hidden" name="back" value="settings">
      <label>Your school ${schoolSelect("school", user.school || "")}</label>
      <label class="inline"><input type="checkbox" name="breaks_only" value="1"${user.breaks_only ? " checked" : ""}> Only email me about trips that fit my breaks</label>
      <p class="muted small" style="margin:0">With a school picked, Seatdip also checks the first day of each break on your routes and shows your breaks on the <a href="/calendar">calendar</a>.</p>
      <button>Save</button>
    </form>
    <h2 id="nearby">Nearby airports</h2>
    ${nearbyForm(user, base, cur)}
    <h2 id="airlines">Airlines</h2>
    ${airlineForm(user, base, wanted)}
    <h2>This device</h2>
    <div class="card">
      <div class="toggle"><div><b>Your page link</b><div class="muted small">It's your login. Bookmark it, and don't share it.</div></div></div>
      <div class="toggle"><div><b>Sign out here</b><div class="muted small">The site stops remembering you on this device. Your link still works.</div></div>
        <a class="btn ghost small" href="/logout">Sign out</a></div>
    </div>
    <h2>Delete account</h2>
    <form method="post" action="${base}/delete" class="card stack">
      <p class="muted small" style="margin:0">Removes your name, email, routes, settings and alert history right away. This can't be undone. <a href="/privacy">Privacy</a></p>
      <label class="inline"><input type="checkbox" name="confirm" value="yes" required> Yes, delete my Seatdip account</label>
      <button class="danger">Delete my account</button>
    </form>`;
  return shell(user, base, "settings", "Settings", body, msg);
}

export async function loadUser(env, user) {
  const { results: watches } = await env.DB.prepare("SELECT * FROM watches WHERE user_id = ? ORDER BY id").bind(user.id).all();
  const { rows, checkedAt } = await latestRows(env);
  const wanted = (user.airlines || "").split(",").filter(Boolean);
  const active = new Set(watches.filter((w) => w.active).map((w) => `${w.origin}-${w.destination}-${w.cabin}`));
  const near = new Set((user.nearby || "").split(",").filter(Boolean));
  const activeDests = new Set(watches.filter((w) => w.active).map((w) => `${w.destination}-${w.cabin}`));
  const fares = bestPerRoute(rows, {
    airlines: wanted, mode: user.airline_mode || "prefer",
    keep: (r) => active.has(`${r.origin}-${r.destination}-${r.cabin}`) ||
      (near.has(r.origin) && activeDests.has(`${r.destination}-${r.cabin}`)),
  });
  return { watches, fares, checkedAt, wanted };
}

function nearbyForm(user, base, home) {
  const options = NEARBY[home] || [];
  if (!options.length) return `<div class="card muted">No nearby airports listed for ${esc(CITY[home] || home)} yet.</div>`;
  const chosen = new Set((user.nearby || "").split(",").filter(Boolean));
  return `<form method="post" action="${base}/nearby" class="card stack">
    <input type="hidden" name="back" value="settings">
    <p class="muted small" style="margin:0">Also watch your routes from airports you'd drive to. You only hear about a nearby sale when it's a real sale and cheaper than the best fare from ${esc(CITY[home] || home)} by at least the amount below.</p>
    <div class="chips">${options.map(([c, h]) => `<label class="chip"><input type="checkbox" name="airport" value="${c}"${chosen.has(c) ? " checked" : ""}> ${esc(CITY[c] || c)} <span class="muted small">${h}h</span></label>`).join("")}</div>
    <label style="max-width:260px">Worth the drive if it saves
      <select name="savings">${NEARBY_SAVINGS.map((v) => `<option value="${v}"${v === (user.nearby_savings || 150) ? " selected" : ""}>$${v} or more</option>`).join("")}</select></label>
    <p class="muted small" style="margin:0">Each nearby airport adds your routes to the checks, so with several picked, each route may be checked a little less often.</p>
    <button>Save nearby airports</button>
  </form>`;
}

function airlineForm(user, base, wanted) {
  const chosen = new Set(wanted);
  const mode = user.airline_mode || "prefer";
  return `<form method="post" action="${base}/airlines" class="card stack">
    <input type="hidden" name="back" value="settings">
    <p class="muted small" style="margin:0">Pick the airlines you'd fly. A trip counts if any flight in it is on one of them, so Delta includes Delta plus a partner like KLM or Korean Air. Pick none for any airline.</p>
    <div class="chips">${AIRLINES.map(([c, n]) => `<label class="chip"><input type="checkbox" name="airline" value="${c}"${chosen.has(c) ? " checked" : ""}> ${n}</label>`).join("")}</div>
    <label class="inline"><input type="radio" name="mode" value="prefer"${mode !== "only" ? " checked" : ""}> Use these, but show other airlines on routes they don't fly</label>
    <label class="inline"><input type="radio" name="mode" value="only"${mode === "only" ? " checked" : ""}> Only these airlines, always</label>
    <button>Save airlines</button>
  </form>`;
}

function packCard(base, key, name, blurb, dests, watches) {
  const have = new Set(watches.map((w) => w.destination));
  const missing = dests.filter((d) => !have.has(d)).length;
  return `<form method="post" action="${base}/pack/${key}" class="card row between nowrap" style="margin:0">
    <input type="hidden" name="back" value="routes">
    <div><b>${esc(name)}</b><div class="muted small">${esc(blurb)}</div>
      <div class="small" style="margin-top:2px">${dests.slice(0, 6).map((d) => esc(CITY[d] || d)).join(", ")}${dests.length > 6 ? ` +${dests.length - 6}` : ""}</div></div>
    ${missing ? `<button class="small">Add ${missing}</button>` : `<span class="muted small" style="white-space:nowrap">All added</span>`}
  </form>`;
}

function routesList(watches, base, lowBy) {
  if (!watches.length) return `<div class="card empty muted">No routes yet. Add some below, or tap "Add any missing starter routes."</div>`;
  const order = ["europe", "canada", "asia", "latam", "caribbean", "us", "other"];
  const names = Object.fromEntries(REGIONS);
  const groups = {};
  for (const w of watches) (groups[regionOf(w.destination)] ||= []).push(w);
  return `<div class="routes">${order.filter((g) => groups[g]).map((g) => `
    <div class="group">${names[g]} &middot; ${groups[g].length}</div>
    ${groups[g].sort((a, b) => (CITY[a.destination] || a.destination).localeCompare(CITY[b.destination] || b.destination)).map((w) => {
      const f = lowBy[`${w.origin}-${w.destination}`];
      return `<details class="${w.active ? "" : "paused"}">
        <summary><div><b>${esc(CITY[w.destination] || w.destination)}</b> <span class="muted small">${w.destination}</span>
          <div class="muted small">${w.origin !== DEFAULT_ORIGIN ? `from ${w.origin}, ` : ""}${CABIN_NAMES[w.cabin] || w.cabin}, ${w.min_nights}-${w.max_nights} nights${w.max_stops === 0 ? ", nonstop" : w.max_stops === 1 ? ", 1 stop max" : ""}, next ${w.months_ahead} mo${w.active ? "" : " &middot; paused"}</div></div>
          <div class="row nowrap">${f ? `<span class="${f.sale ? "badge sale" : "muted small"}">${money(f.price)}</span>` : ""}<span class="chev">&rsaquo;</span></div></summary>
        <form method="post" action="${base}/watch/${w.id}" class="stack">
          <input type="hidden" name="back" value="routes">
          <a class="small" href="/r/${w.origin}-${w.destination}">Price history and every date for this route &rsaquo;</a>
          ${optionFields(w)}
          <div class="row">
            <button>Save</button>
            <button formaction="${base}/watch/${w.id}/toggle" class="ghost">${w.active ? "Pause" : "Resume"}</button>
            <button formaction="${base}/watch/${w.id}/delete" class="danger">Remove</button>
          </div>
        </form>
      </details>`;
    }).join("")}`).join("")}</div>`;
}

function optionFields(w) {
  return `
    <div class="row">
      <label>Cabin <select name="cabin">${CABINS.map((c) => `<option value="${c}"${c === w.cabin ? " selected" : ""}>${CABIN_NAMES[c]}</option>`).join("")}</select></label>
      <label>Look ahead <select name="months_ahead">${[1, 2, 3, 4, 6, 9, 11].map((m) => `<option value="${m}"${m == w.months_ahead ? " selected" : ""}>${m} month${m > 1 ? "s" : ""}</option>`).join("")}</select></label>
    </div>
    <div class="row">
      <label>Shortest trip <input name="min_nights" type="number" inputmode="numeric" min="1" max="30" value="${w.min_nights}"></label>
      <label>Longest trip <input name="max_nights" type="number" inputmode="numeric" min="1" max="30" value="${w.max_nights}"></label>
    </div>
    <label>Stops <select name="max_stops">
      <option value=""${w.max_stops == null ? " selected" : ""}>Any (up to 1 stop each way)</option>
      <option value="0"${w.max_stops === 0 ? " selected" : ""}>Nonstop only</option>
    </select></label>
    <div class="row">
      <label>Sale means at least <select name="drop_pct">${[15, 20, 25, 30, 40, 50].map((p) => `<option value="${p}"${p == w.drop_pct ? " selected" : ""}>${p}% off</option>`).join("")}</select></label>
      <label>Or alert under <input name="max_price" type="number" inputmode="numeric" min="1" value="${w.max_price ?? ""}" placeholder="No limit"></label>
    </div>`;
}

export function readOptions(form) {
  const int = (k, d, lo, hi) => {
    const v = parseInt(form.get(k), 10);
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  };
  let min = int("min_nights", 5, 1, 30), max = int("max_nights", 10, 1, 30);
  if (min > max) [min, max] = [max, min];
  const cabin = CABINS.includes(form.get("cabin")) ? form.get("cabin") : "ECONOMY";
  const mp = parseInt(form.get("max_price"), 10);
  const ms = String(form.get("max_stops") ?? "");
  return {
    cabin, min, max,
    maxStops: ms === "0" ? 0 : ms === "1" ? 1 : null,
    months: int("months_ahead", 6, 1, 11),
    drop: int("drop_pct", 30, 5, 80),
    maxPrice: Number.isFinite(mp) && mp > 0 ? mp : null,
  };
}

export function packInserts(env, userId, origin, key, existing) {
  if (key === "starter") return starterInserts(env, userId, origin, existing);
  const pk = PACKS[key];
  const have = new Set(existing);
  return pk.dests.filter((d) => d !== origin && !have.has(d)).map((d) =>
    env.DB.prepare("INSERT INTO watches (user_id, origin, destination, min_nights, max_nights) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, origin, d, pk.nights[0], pk.nights[1]));
}

export function starterInserts(env, userId, origin, existing) {
  const have = new Set(existing);
  return DEFAULT_ROUTES.filter(([d]) => d !== origin && !have.has(d)).map(([d, lo, hi]) =>
    env.DB.prepare("INSERT INTO watches (user_id, origin, destination, min_nights, max_nights) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, origin, d, lo, hi));
}

export async function userAction(env, user, action, form) {
  if (action === "school") {
    const school = SCHOOLS[form.get("school")] ? String(form.get("school")) : null;
    await env.DB.prepare("UPDATE users SET school = ?, breaks_only = ? WHERE id = ?")
      .bind(school, school && form.get("breaks_only") ? 1 : 0, user.id).run();
    return school ? `Saved. ${SCHOOLS[school].name} breaks are on your calendar.` : "No school set";
  }
  if (action === "booking-add") {
    const o = code(form.get("origin")), d = code(form.get("destination"));
    const dep = String(form.get("depart") || ""), ret = String(form.get("return") || "");
    const paid = parseInt(form.get("paid"), 10);
    const airline = AIRLINE_CODES.has(form.get("airline")) ? form.get("airline") : null;
    const drop = [25, 40, 75, 100, 150].includes(parseInt(form.get("min_drop"), 10)) ? parseInt(form.get("min_drop"), 10) : 40;
    const today = new Date().toISOString().slice(0, 10);
    if (!o || !d || o === d) return "Use 3-letter airport codes, like ATL and LIS";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dep) || !/^\d{4}-\d{2}-\d{2}$/.test(ret) || dep <= today || ret <= dep) return "Check the dates: leave after today, return after you leave";
    if (!(paid >= 20 && paid <= 20000)) return "Enter the price you paid";
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM bookings WHERE user_id = ?").bind(user.id).first();
    if (n.n >= 10) return "That's 10 trips, the limit. Remove an old one first.";
    await env.DB.prepare("INSERT INTO bookings (user_id, origin, destination, depart_date, return_date, airline, price_paid, min_drop) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(user.id, o, d, dep, ret, airline, paid, drop).run();
    return `Watching your ${CITY[d] || d} trip. First check within a few hours.`;
  }
  const bm = action.match(/^(booking|budget)\/(\d+)\/delete$/);
  if (bm) {
    const table = bm[1] === "booking" ? "bookings" : "budget_watches";
    await env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`).bind(bm[2], user.id).run();
    if (bm[1] === "budget") await env.DB.prepare("DELETE FROM budget_alerts WHERE budget_id = ?").bind(bm[2]).run();
    return "Removed";
  }
  if (action === "budget-add") {
    const o = code(form.get("origin"));
    const max = parseInt(form.get("max"), 10);
    const region = REGIONS.some(([r]) => r === form.get("region")) && form.get("region") !== "all" ? String(form.get("region")) : "any";
    if (!o) return "Use a 3-letter airport code, like ATL";
    if (!(max >= 50 && max <= 5000)) return "Pick a budget between $50 and $5,000";
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM budget_watches WHERE user_id = ?").bind(user.id).first();
    if (n.n >= 5) return "That's 5 budget watches, the limit";
    await env.DB.prepare("INSERT INTO budget_watches (user_id, origin, max_price, region) VALUES (?, ?, ?, ?)").bind(user.id, o, max, region).run();
    return `Watching anywhere under ${money(max)} from ${CITY[o] || o}`;
  }
  if (action === "alerts") {
    await env.DB.prepare("UPDATE users SET active = ? WHERE id = ?").bind(user.active ? 0 : 1, user.id).run();
    return user.active ? "Sale emails paused" : "Sale emails are back on";
  }
  if (action === "digest") {
    await env.DB.prepare("UPDATE users SET digest = ? WHERE id = ?").bind(user.digest ? 0 : 1, user.id).run();
    return user.digest ? "Check-in emails off" : "Check-in emails on";
  }
  if (action === "home") {
    const to = String(form.get("origin") || "").toUpperCase();
    if (!/^[A-Z]{3}$/.test(to)) return "Pick an airport";
    const { results: ws } = await env.DB.prepare("SELECT id, origin, destination FROM watches WHERE user_id = ?").bind(user.id).all();
    const counts = {};
    for (const w of ws) counts[w.origin] = (counts[w.origin] || 0) + 1;
    const from = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!from || from === to) return "That's already your home airport";
    const taken = new Set(ws.filter((w) => w.origin === to).map((w) => w.destination));
    const stmts = [];
    for (const w of ws.filter((x) => x.origin === from)) {
      if (w.destination === to || taken.has(w.destination)) {
        stmts.push(env.DB.prepare("DELETE FROM alerts WHERE watch_id = ?").bind(w.id), env.DB.prepare("DELETE FROM watches WHERE id = ?").bind(w.id));
      } else {
        stmts.push(env.DB.prepare("UPDATE watches SET origin = ? WHERE id = ?").bind(to, w.id));
        taken.add(w.destination);
      }
    }
    stmts.push(env.DB.prepare("UPDATE users SET nearby = NULL WHERE id = ?").bind(user.id));
    if (stmts.length) await env.DB.batch(stmts);
    return `Home airport is now ${CITY[to] || to}. New fares show up after the next check.`;
  }
  if (action === "nearby") {
    const { results: ws } = await env.DB.prepare("SELECT origin, COUNT(*) AS n FROM watches WHERE user_id = ? GROUP BY origin ORDER BY n DESC").bind(user.id).all();
    const home = ws[0]?.origin || DEFAULT_ORIGIN;
    const allowed = new Set((NEARBY[home] || []).map(([c]) => c));
    const picked = form.getAll("airport").map(String).filter((c) => allowed.has(c));
    const sv = parseInt(form.get("savings"), 10);
    const savings = NEARBY_SAVINGS.includes(sv) ? sv : 150;
    await env.DB.prepare("UPDATE users SET nearby = ?, nearby_savings = ? WHERE id = ?")
      .bind(picked.length ? picked.join(",") : null, savings, user.id).run();
    return picked.length ? `Also watching from ${picked.map((c) => CITY[c] || c).join(", ")}. Fares show up after the next check.` : "Home airport only";
  }
  if (action === "airlines") {
    const picked = form.getAll("airline").map(String).filter((c) => AIRLINE_CODES.has(c));
    const mode = form.get("mode") === "only" ? "only" : "prefer";
    await env.DB.prepare("UPDATE users SET airlines = ?, airline_mode = ? WHERE id = ?")
      .bind(picked.length ? picked.join(",") : null, mode, user.id).run();
    return picked.length ? `Airlines saved: ${picked.map(airlineName).join(", ")}` : "Any airline now counts";
  }
  const { results: mine } = await env.DB.prepare("SELECT origin, destination FROM watches WHERE user_id = ?").bind(user.id).all();
  const pm = action.match(/^(?:pack\/)?(starter|[a-z0-9]+)$/);
  if (pm && (pm[1] === "starter" || PACKS[pm[1]])) {
    const origin = mine[0]?.origin || DEFAULT_ORIGIN;
    const have = mine.filter((w) => w.origin === origin).map((w) => w.destination);
    const inserts = packInserts(env, user.id, origin, pm[1], have).slice(0, Math.max(0, MAX_ROUTES - mine.length));
    if (!inserts.length) return mine.length >= MAX_ROUTES ? `You're at the limit of ${MAX_ROUTES} routes` : "You already have all of those";
    await env.DB.batch(inserts);
    return `Added ${inserts.length} route${inserts.length > 1 ? "s" : ""}`;
  }
  if (action === "add") {
    const origin = code(form.get("origin"));
    const dests = (form.get("destinations") || "").toString().split(/[\s,]+/).map(code).filter(Boolean);
    if (!origin || dests.length === 0) return "Use 3-letter airport codes, like ATL or FCO";
    const o = readOptions(form);
    const have = new Set(mine.map((w) => `${w.origin}-${w.destination}`));
    const adding = [...new Set(dests)].filter((d) => d !== origin && !have.has(`${origin}-${d}`))
      .slice(0, Math.max(0, MAX_ROUTES - mine.length));
    if (adding.length === 0) return mine.length >= MAX_ROUTES ? `You're at the limit of ${MAX_ROUTES} routes. Remove one first.` : "You're already watching those";
    await env.DB.batch(adding.map((d) =>
      env.DB.prepare(`INSERT INTO watches (user_id, origin, destination, cabin, min_nights, max_nights, months_ahead, drop_pct, max_price, max_stops)
                      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(user.id, origin, d, o.cabin, o.min, o.max, o.months, o.drop, o.maxPrice, o.maxStops)));
    return `Added ${adding.map((d) => CITY[d] || d).join(", ")}`;
  }
  const m = action.match(/^watch\/(\d+)(?:\/(toggle|delete))?$/);
  if (m) {
    const id = m[1];
    const w = await env.DB.prepare("SELECT * FROM watches WHERE id = ? AND user_id = ?").bind(id, user.id).first();
    if (!w) return "That route isn't yours";
    const label = CITY[w.destination] || w.destination;
    if (m[2] === "toggle") {
      await env.DB.prepare("UPDATE watches SET active = ? WHERE id = ?").bind(w.active ? 0 : 1, id).run();
      return `${label} ${w.active ? "paused" : "resumed"}`;
    }
    if (m[2] === "delete") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM alerts WHERE watch_id = ?").bind(id),
        env.DB.prepare("DELETE FROM watches WHERE id = ?").bind(id),
      ]);
      return `Removed ${label}`;
    }
    const o = readOptions(form);
    await env.DB.prepare(`UPDATE watches SET cabin = ?, min_nights = ?, max_nights = ?, months_ahead = ?, drop_pct = ?, max_price = ?, max_stops = ? WHERE id = ?`)
      .bind(o.cabin, o.min, o.max, o.months, o.drop, o.maxPrice, o.maxStops, id).run();
    return `Saved ${label}`;
  }
  return "Unknown action";
}

function code(v) {
  const c = (v || "").toString().trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : null;
}
