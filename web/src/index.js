// Flightwatch web: a Cloudflare Worker that reads and writes the D1 database.
//   /                   landing page with live deals and sign-up
//   /fares              public board of the best current fare on every route
//   /r/ATL-DUB          one route: 60-day price chart, book-or-wait, every date
//   /u/<token>          a person's page: best fares on their routes plus settings
//   /u/<token>/fares    every route they watch, best fare first
//   /admin/<ADMIN_KEY>  add people and copy their links

import { bestPerRoute, fareCard, latestRows, sortFares } from "./board.js";
import {
  AIRLINES, AIRLINE_CODES, AIRPORTS, CABINS, CABIN_NAMES, CITY, DEFAULT_ORIGIN, DEFAULT_ROUTES,
  MAX_ROUTES, MAX_USERS, PACKS, REGIONS, SIGNUPS_PER_DAY, SIGNUPS_PER_IP_PER_DAY, SIGNUP_ORIGINS,
  airlineName, regionOf,
} from "./data.js";
import { dispatch } from "./github.js";
import { landingPage } from "./landing.js";
import { routePage } from "./route.js";
import { ago, esc, money, page, redirect } from "./ui.js";

export default {
  // Cloudflare cron (wrangler.toml): start the price check on time
  async scheduled(event, env, ctx) {
    const r = await dispatch(env, "check.yml", { source: "cloudflare" });
    await env.DB.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES ('cf_dispatch', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).bind(r.ok ? "ok" : `error: ${r.error}`).run();
  },

  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (e) {
      console.error(e);
      return page("Something went wrong", `<h1>Something went wrong</h1><p class="lede">Try again in a minute.</p>`, { status: 500 });
    }
  },
};

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const parts = url.pathname.split("/").filter(Boolean);
  const method = request.method;

  if (parts.length === 0) return landingPage(env, url);
  if (parts[0] === "fares" && method === "GET") return faresPage(env, url);
  if (parts[0] === "r" && parts[1] && method === "GET") {
    const m = parts[1].toUpperCase().match(/^([A-Z]{3})-([A-Z]{3})$/);
    if (m) return routePage(env, url, m[1], m[2], `<a href="/fares">Fares</a><a href="/#signup">Sign up</a>`);
  }
  if (parts[0] === "signup" && method === "POST") return signup(request, env, ctx);
  if (parts[0] === "link" && method === "POST") return lostLink(request, env, ctx);

  if (parts[0] === "u" && parts[1]) {
    const user = await env.DB.prepare("SELECT * FROM users WHERE token = ?").bind(parts[1]).first();
    if (!user) return page("Link not found", `<h1>Link not found</h1><p class="lede">This link doesn't work. Ask whoever runs Flightwatch for a new one.</p>`, { status: 404 });
    const base = `/u/${parts[1]}`;
    if (method === "GET" && parts.length === 2) {
      let msg = url.searchParams.get("m");
      if (!user.confirmed) {  // first visit from the welcome email confirms the account
        await env.DB.prepare("UPDATE users SET confirmed = 1 WHERE id = ?").bind(user.id).run();
        user.confirmed = 1;
        msg = "You're confirmed. Alerts are on. Bookmark this page, it's your login.";
      }
      return userPage(env, user, base, msg);
    }
    if (method === "GET" && parts[2] === "fares") return userFares(env, user, base, url);
    if (method === "POST") {
      const form = await readForm(request);
      const msg = await userAction(env, user, parts.slice(2).join("/"), form);
      const back = form.get("back") === "routes" ? "#routes" : "";
      return redirect(`${base}?m=${encodeURIComponent(msg)}${back}`);
    }
  }

  if (parts[0] === "admin") {
    if (!env.ADMIN_KEY || parts[1] !== env.ADMIN_KEY) return page("Not found", "<h1>Not found</h1>", { status: 404 });
    const base = `/admin/${parts[1]}`;
    if (method === "GET") return adminPage(env, url, base, url.searchParams.get("m"));
    if (method === "POST" && parts[2] === "user") {
      const form = await readForm(request);
      const name = (form.get("name") || "").toString().trim();
      const email = (form.get("email") || "").toString().trim().toLowerCase();
      if (!name || !email.includes("@")) return redirect(`${base}?m=${encodeURIComponent("Need a name and email")}`);
      let userId;
      try {
        const r = await env.DB.prepare("INSERT INTO users (name, email, token, basecamp) VALUES (?, ?, ?, ?)")
          .bind(name, email, randomToken(), form.get("basecamp") ? 1 : 0).run();
        userId = r.meta.last_row_id;
      } catch {
        return redirect(`${base}?m=${encodeURIComponent("That email is already added")}`);
      }
      const origin = code(form.get("origin")) || DEFAULT_ORIGIN;
      if (form.get("starter")) await env.DB.batch(starterInserts(env, userId, origin, []));
      return redirect(`${base}?m=${encodeURIComponent(`Added ${name}${form.get("starter") ? " with the starter routes" : ""}`)}`);
    }
    if (method === "POST" && parts[2] === "signups") {
      const cur = await env.DB.prepare("SELECT value FROM settings WHERE key = 'signups_open'").first();
      const next = cur?.value === "0" ? "1" : "0";
      await env.DB.prepare(`INSERT INTO settings (key, value, updated_at) VALUES ('signups_open', ?, datetime('now'))
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).bind(next).run();
      return redirect(`${base}?m=${encodeURIComponent(next === "1" ? "Sign-ups are open" : "Sign-ups are closed")}`);
    }
    if (method === "POST" && parts[2] === "check") {
      const r = await dispatch(env, "check.yml", { source: "manual" });
      return redirect(`${base}?m=${encodeURIComponent(r.ok ? "Price check started. Takes about 10 minutes." : `Couldn't start it: ${r.error}`)}`);
    }
    if (method === "POST" && parts[2] === "link" && parts[3]) {
      await env.DB.prepare("UPDATE users SET token = ? WHERE id = ?").bind(randomToken(), parts[3]).run();
      return redirect(`${base}?m=${encodeURIComponent("New link made. The old one no longer works.")}`);
    }
  }

  return page("Not found", "<h1>Not found</h1>", { status: 404 });
}

// ---------- public board ----------

async function faresPage(env, url) {
  const region = url.searchParams.get("region") || "all";
  const airline = AIRLINE_CODES.has(url.searchParams.get("airline")) ? url.searchParams.get("airline") : "";
  const sort = url.searchParams.get("sort") === "price" ? "price" : "deal";
  const { rows, checkedAt } = await latestRows(env);

  let fares = bestPerRoute(rows, { airlines: airline ? [airline] : [], mode: "only" });
  const counts = Object.fromEntries(REGIONS.map(([r]) => [r, 0]));
  for (const f of fares) { counts.all++; counts[f.region]++; }
  if (region !== "all") fares = fares.filter((f) => f.region === region);
  fares = sortFares(fares, sort);
  const sales = fares.filter((f) => f.sale).length;

  const q = (o) => {
    const p = new URLSearchParams({ region, airline, sort, ...o });
    for (const [k, v] of [...p]) if (!v || (k === "region" && v === "all") || (k === "sort" && v === "deal")) p.delete(k);
    const s = p.toString();
    return s ? `/fares?${s}` : "/fares";
  };
  const pills = REGIONS.filter(([r]) => r === "all" || counts[r])
    .map(([r, n]) => `<a class="pill${r === region ? " on" : ""}" href="${q({ region: r })}">${n} <span class="muted">${counts[r]}</span></a>`).join("");

  const body = `
    <h1>Best fares right now</h1>
    <p class="lede">The best round trip on every route Flightwatch watches, compared to Google's typical price for the same trip. Tap a fare for its price history and every date.</p>
    <div class="stat"><span>Checked ${ago(checkedAt)}</span><span>${counts.all} routes</span><span>${sales ? `<b style="color:var(--sale)">${sales} on sale</b>` : "No big sales right now"}</span></div>
    <div class="pills">${pills}</div>
    ${filterForm(url, { region, airline, sort })}
    ${fares.length ? `<div class="fares">${fares.map((f) => fareCard(f, airline)).join("")}</div>`
      : `<div class="card empty muted">${airline ? `No ${esc(airlineName(airline))} fares on these routes in the latest check.` : "No fares yet. The first check fills this in."}</div>`}
    <p class="muted small" style="margin-top:16px"><b>Sale</b> means below Google's usual range, at least 30% under the typical price, and at least $150 saved. Those are the fares Flightwatch emails about.</p>
    <div class="card" style="margin-top:18px;text-align:center"><b>Get an email when these go on sale</b>
      <p class="muted small" style="margin:6px 0 12px">Free. Only big sales.</p><a class="btn" href="/#signup">Get free alerts</a></div>`;
  return page("Flightwatch: best fares", body, { wide: true, nav: `<a href="/fares" class="on">Fares</a><a href="/#signup">Sign up</a>` });
}

function filterForm(url, { region, airline, sort }, action = "/fares") {
  return `<form method="get" action="${action}" class="filters">
    ${region && region !== "all" ? `<input type="hidden" name="region" value="${esc(region)}">` : ""}
    <select name="airline" onchange="this.form.submit()" aria-label="Airline">
      <option value="">Any airline</option>
      ${AIRLINES.map(([c, n]) => `<option value="${c}"${c === airline ? " selected" : ""}>${n}</option>`).join("")}
    </select>
    <select name="sort" onchange="this.form.submit()" aria-label="Sort">
      <option value="deal"${sort === "deal" ? " selected" : ""}>Biggest discount</option>
      <option value="price"${sort === "price" ? " selected" : ""}>Lowest price</option>
    </select>
    <noscript><button class="small">Go</button></noscript>
  </form>`;
}

// ---------- a person's pages ----------

async function loadUser(env, user) {
  const { results: watches } = await env.DB.prepare("SELECT * FROM watches WHERE user_id = ? ORDER BY id").bind(user.id).all();
  const { rows, checkedAt } = await latestRows(env);
  const wanted = (user.airlines || "").split(",").filter(Boolean);
  const active = new Set(watches.filter((w) => w.active).map((w) => `${w.origin}-${w.destination}-${w.cabin}`));
  const fares = bestPerRoute(rows, {
    airlines: wanted, mode: user.airline_mode || "prefer",
    keep: (r) => active.has(`${r.origin}-${r.destination}-${r.cabin}`),
  });
  return { watches, fares, checkedAt, wanted };
}

function userNav(base, on) {
  return `<a href="${base}"${on === "home" ? ' class="on"' : ""}>You</a><a href="${base}/fares"${on === "fares" ? ' class="on"' : ""}>Your fares</a><a href="/fares">All</a>`;
}

async function userPage(env, user, base, msg) {
  const { watches, fares, checkedAt, wanted } = await loadUser(env, user);
  const top = sortFares(fares, "deal").slice(0, 4);
  const lowBy = Object.fromEntries(fares.map((f) => [`${f.origin}-${f.destination}`, f]));
  const airlineText = wanted.length
    ? `${wanted.map(airlineName).join(", ")}${user.airline_mode === "only" ? " only" : ", others if needed"}` : "Any airline";

  const body = `
    ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
    <h1>Hi ${esc(user.name)}</h1>
    <p class="lede">Flightwatch checks your ${watches.length} routes every few hours and emails ${esc(user.email)} only when a fare is truly on sale.</p>

    <div class="row between"><h2 style="margin:18px 0 0">Best on your routes</h2><a class="small" href="${base}/fares">See all &rsaquo;</a></div>
    <div class="stat" style="margin-top:4px"><span>Checked ${ago(checkedAt)}</span><span>${esc(airlineText)}</span></div>
    ${top.length ? `<div class="fares" style="grid-template-columns:1fr">${top.map(fareCard).join("")}</div>`
      : `<div class="card empty muted">Fares show up here after the next check.</div>`}

    <h2>Alerts</h2>
    <div class="card">
      <div class="toggle"><div><b>Sale emails ${user.active ? "on" : "paused"}</b><div class="muted small">When a fare is below its usual range, 30%+ off and saves $150+</div></div>
        <form method="post" action="${base}/alerts"><button class="${user.active ? "ghost " : ""}small">${user.active ? "Pause" : "Turn on"}</button></form></div>
      <div class="toggle"><div><b>Check-in email ${user.digest ? "on" : "off"}</b><div class="muted small">Sunday and Wednesday at 10 AM: proof it's running and the closest fares</div></div>
        <form method="post" action="${base}/digest"><button class="ghost small">${user.digest ? "Turn off" : "Turn on"}</button></form></div>
    </div>

    <h2>Airlines</h2>
    ${airlineForm(user, base, wanted)}

    <h2 id="routes">Your routes <span class="muted" style="font-weight:500">${watches.length}</span></h2>
    ${routesList(watches, base, lowBy)}

    <h2>Add routes</h2>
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
    <p class="muted small" style="margin-top:-4px">Add a whole set of routes in one tap. Ones you already have are skipped.</p>
    <div class="stack">
      ${packCard(base, "starter", "Starter routes", `${DEFAULT_ROUTES.length} popular trips to Europe, Canada and Asia`, DEFAULT_ROUTES.map(([d]) => d), watches)}
      ${Object.entries(PACKS).map(([k, pk]) => packCard(base, k, pk.name, pk.blurb, pk.dests, watches)).join("")}
    </div>
    <datalist id="airports">${AIRPORTS.map(([c, n]) => `<option value="${c}">${n}</option>`).join("")}</datalist>`;
  return page("Your Flightwatch", body, { nav: userNav(base, "home") });
}

async function userFares(env, user, base, url) {
  const { fares, checkedAt, wanted } = await loadUser(env, user);
  const sort = url.searchParams.get("sort") === "price" ? "price" : "deal";
  const region = url.searchParams.get("region") || "all";
  const counts = Object.fromEntries(REGIONS.map(([r]) => [r, 0]));
  for (const f of fares) { counts.all++; counts[f.region]++; }
  const shown = sortFares(region === "all" ? fares : fares.filter((f) => f.region === region), sort);
  const pills = REGIONS.filter(([r]) => r === "all" || counts[r])
    .map(([r, n]) => `<a class="pill${r === region ? " on" : ""}" href="${base}/fares?region=${r}&sort=${sort}">${n} <span class="muted">${counts[r]}</span></a>`).join("");
  const body = `
    <h1>Your fares</h1>
    <p class="lede">The best current fare on each of your routes${wanted.length ? ` on ${esc(wanted.map(airlineName).join(", "))}` : ""}.</p>
    <div class="stat"><span>Checked ${ago(checkedAt)}</span><span>${fares.filter((f) => f.sale).length} on sale</span></div>
    <div class="pills">${pills}</div>
    <div class="filters"><a class="pill${sort === "deal" ? " on" : ""}" href="${base}/fares?region=${region}">Biggest discount</a><a class="pill${sort === "price" ? " on" : ""}" href="${base}/fares?region=${region}&sort=price">Lowest price</a></div>
    ${shown.length ? `<div class="fares">${shown.map(fareCard).join("")}</div>` : `<div class="card empty muted">Nothing here yet.</div>`}`;
  return page("Your fares", body, { nav: userNav(base, "fares"), wide: true });
}

function airlineForm(user, base, wanted) {
  const chosen = new Set(wanted);
  const mode = user.airline_mode || "prefer";
  return `<form method="post" action="${base}/airlines" class="card stack">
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

function readOptions(form) {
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

function packInserts(env, userId, origin, key, existing) {
  if (key === "starter") return starterInserts(env, userId, origin, existing);
  const pk = PACKS[key];
  const have = new Set(existing);
  return pk.dests.filter((d) => d !== origin && !have.has(d)).map((d) =>
    env.DB.prepare("INSERT INTO watches (user_id, origin, destination, min_nights, max_nights) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, origin, d, pk.nights[0], pk.nights[1]));
}

function starterInserts(env, userId, origin, existing) {
  const have = new Set(existing);
  return DEFAULT_ROUTES.filter(([d]) => d !== origin && !have.has(d)).map(([d, lo, hi]) =>
    env.DB.prepare("INSERT INTO watches (user_id, origin, destination, min_nights, max_nights) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, origin, d, lo, hi));
}

async function userAction(env, user, action, form) {
  if (action === "alerts") {
    await env.DB.prepare("UPDATE users SET active = ? WHERE id = ?").bind(user.active ? 0 : 1, user.id).run();
    return user.active ? "Sale emails paused" : "Sale emails are back on";
  }
  if (action === "digest") {
    await env.DB.prepare("UPDATE users SET digest = ? WHERE id = ?").bind(user.digest ? 0 : 1, user.id).run();
    return user.digest ? "Check-in emails off" : "Check-in emails on";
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

// ---------- sign-up ----------

async function signup(request, env, ctx) {
  const form = await readForm(request);
  const back = (m) => redirect(`/?m=${encodeURIComponent(m)}#signup`);
  if (form.get("website")) return back("Thanks! Check your email.");  // bot filled the hidden field
  const open = await env.DB.prepare("SELECT value FROM settings WHERE key = 'signups_open'").first();
  if (open?.value === "0") return back("Sign-ups are closed for the moment.");
  const name = (form.get("name") || "").toString().trim().slice(0, 40);
  const email = (form.get("email") || "").toString().trim().toLowerCase().slice(0, 120);
  const origin = SIGNUP_ORIGINS.includes(form.get("origin")) ? form.get("origin") : SIGNUP_ORIGINS[0];
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return back("Please enter your first name and a real email.");

  const ip = request.headers.get("cf-connecting-ip") || "";
  const ipHash = await sha(ip + (env.ADMIN_KEY || ""));
  const counts = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM signups WHERE ip = ? AND created_at >= datetime('now', '-1 day')) AS mine,
            (SELECT COUNT(*) FROM signups WHERE created_at >= datetime('now', '-1 day')) AS today,
            (SELECT COUNT(*) FROM users) AS users`
  ).bind(ipHash).first();
  if (counts.mine >= SIGNUPS_PER_IP_PER_DAY || counts.today >= SIGNUPS_PER_DAY) return back("Too many sign-ups right now. Try again tomorrow.");
  await env.DB.prepare("INSERT INTO signups (ip, email) VALUES (?, ?)").bind(ipHash, email).run();

  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) {
    // Same answer either way, so nobody can use this form to check who's signed up
    await queueEmail(env, ctx, "link", existing.id);
    return back("Thanks! Check your email for your link.");
  }
  if (counts.users >= MAX_USERS) return back("Flightwatch is full for now. Check back soon.");

  const r = await env.DB.prepare(
    "INSERT INTO users (name, email, token, confirmed, source, digest) VALUES (?, ?, ?, 0, 'signup', ?)"
  ).bind(name, email, randomToken(), form.get("digest") ? 1 : 0).run();
  const userId = r.meta.last_row_id;
  const inserts = starterInserts(env, userId, origin, []);
  for (const k of form.getAll("pack").map(String)) if (PACKS[k]) inserts.push(...packInserts(env, userId, origin, k, []));
  await env.DB.batch(inserts.slice(0, MAX_ROUTES));
  await queueEmail(env, ctx, "welcome", userId);
  return back(`Thanks, ${name}! Check your email and tap the link to turn on your alerts.`);
}

async function lostLink(request, env, ctx) {
  const form = await readForm(request);
  const back = (m) => redirect(`/?m=${encodeURIComponent(m)}#signup`);
  const email = (form.get("email") || "").toString().trim().toLowerCase();
  const msg = "If that email is signed up, your link is on its way.";
  if (form.get("website") || !email) return back(msg);
  const u = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (u) {
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM outbox WHERE user_id = ? AND created_at >= datetime('now', '-1 day')"
    ).bind(u.id).first();
    if (recent.n < 3) await queueEmail(env, ctx, "link", u.id);
  }
  return back(msg);
}

async function queueEmail(env, ctx, kind, userId) {
  await env.DB.prepare("INSERT INTO outbox (kind, user_id) VALUES (?, ?)").bind(kind, userId).run();
  // Send now through GitHub Actions; the next price check sends it anyway if this fails
  ctx.waitUntil(dispatch(env, "send-emails.yml").then((r) => r.ok || console.log("dispatch failed", r.error)));
}

async function sha(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------- admin ----------

async function adminPage(env, url, base, msg) {
  const { results: users } = await env.DB.prepare(
    `SELECT u.*, (SELECT COUNT(*) FROM watches w WHERE w.user_id = u.id) AS routes,
            (SELECT COUNT(*) FROM alerts a JOIN watches w ON w.id = a.watch_id WHERE w.user_id = u.id) AS alerts
     FROM users u ORDER BY u.name`
  ).all();
  const last = await env.DB.prepare("SELECT MAX(checked_at) AS t, COUNT(DISTINCT origin || destination || cabin) AS routes FROM prices WHERE checked_at >= datetime('now', '-1 day')").first();
  const st = await env.DB.prepare(
    `SELECT (SELECT value FROM settings WHERE key = 'signups_open') AS open,
            (SELECT value || ' (' || updated_at || ' UTC)' FROM settings WHERE key = 'cf_dispatch') AS cf,
            (SELECT COUNT(*) FROM users WHERE confirmed = 0) AS pending,
            (SELECT COUNT(*) FROM outbox WHERE sent_at IS NULL) AS queued,
            (SELECT error FROM outbox WHERE error IS NOT NULL ORDER BY id DESC LIMIT 1) AS mailerr`
  ).first();
  const rows = users.map((u) => {
    const link = u.token ? `${url.origin}/u/${u.token}` : "";
    return `<div class="card">
      <div class="row between nowrap"><div><b>${esc(u.name)}</b> <span class="muted small">${esc(u.email)}</span>
        <div class="muted small">${u.confirmed ? "" : "Not confirmed &middot; "}${u.source === "signup" ? "Signed up &middot; " : ""}${u.routes} routes &middot; ${u.alerts} sale emails${u.airlines ? ` &middot; ${esc(u.airlines.split(",").map(airlineName).join(", "))}` : ""}${u.digest ? " &middot; check-ins" : ""}${u.basecamp ? " &middot; Basecamp" : ""}${u.active ? "" : " &middot; paused"}</div></div>
        <form method="post" action="${base}/link/${u.id}"><button class="ghost small">New link</button></form></div>
      ${link ? `<input readonly value="${link}" onclick="this.select()" class="small" style="margin-top:10px">
        <div class="row" style="margin-top:8px"><a class="btn small ghost" href="${link}">Open</a><a class="btn small" href="mailto:${esc(u.email)}?subject=${encodeURIComponent("You're on Flightwatch (free flight sale alerts)")}&body=${encodeURIComponent(inviteText(u.name, link))}">Email it to them</a></div>` : ""}
    </div>`;
  }).join("");
  const body = `
    ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
    <h1>Admin</h1>
    <div class="stat"><span>${users.length} people${st.pending ? ` (${st.pending} not confirmed yet)` : ""}</span><span>Last check ${ago(last?.t)}</span><span>${last?.routes || 0} routes checked today</span></div>
    <div class="card">
      <div class="toggle"><div><b>Sign-ups ${st.open === "0" ? "closed" : "open"}</b><div class="muted small">Anyone can join from the home page</div></div>
        <form method="post" action="${base}/signups"><button class="ghost small">${st.open === "0" ? "Open" : "Close"}</button></form></div>
      <div class="toggle"><div><b>Run a price check now</b><div class="muted small">On-time trigger: ${esc(st.cf || "not run yet")}</div></div>
        <form method="post" action="${base}/check"><button class="ghost small">Start</button></form></div>
      ${st.queued || st.mailerr ? `<div class="toggle"><div><b>Email queue</b><div class="muted small">${st.queued} waiting${st.mailerr ? `, last error: ${esc(st.mailerr)}` : ""}</div></div></div>` : ""}
    </div>
    <h2>Add someone</h2>
    <form method="post" action="${base}/user" class="card stack">
      <div class="row"><label>Name <input name="name" required></label><label>Email <input name="email" type="email" required></label></div>
      <label style="max-width:140px">Home airport <input name="origin" list="airports" value="${DEFAULT_ORIGIN}" maxlength="3" class="code"></label>
      <label class="inline"><input type="checkbox" name="starter" checked> Start with the ${DEFAULT_ROUTES.length} starter routes (Europe, Canada and Asia)</label>
      <label class="inline"><input type="checkbox" name="basecamp"> Send their alerts to Basecamp instead of email</label>
      <button>Add</button>
    </form>
    <datalist id="airports">${AIRPORTS.map(([c, n]) => `<option value="${c}">${n}</option>`).join("")}</datalist>
    <h2>People</h2>
    ${rows || `<p class="muted">Nobody yet.</p>`}`;
  return page("Flightwatch admin", body, { nav: `<a href="/">All fares</a>` });
}

function inviteText(name, link) {
  return `Hey ${name},

I added you to Flightwatch, a free flight sale alert tool I built. It checks Google Flights every few hours for routes you pick and only emails you when a fare is actually on sale.

Your private page (it's your login, so don't share it):
${link}

How it works: every fare is compared to Google's own typical price for that exact trip. You only get an email when a fare is below the usual range, at least 30% under typical, and saves at least $150. Each email shows the price vs normal, the airline, how long the sale runs, and a link for every sale date.

Setup:
1. Open your link. You start with ${DEFAULT_ROUTES.length} routes from Atlanta to Europe, Canada and Asia, and the best current fare on your routes is at the top.
2. Remove routes you don't want, or add your own under "Add routes" (several airport codes at once works, like FCO, LIS, ATH).
3. Tap a route to change cabin, trip length, how far ahead to look, or how big a drop counts.
4. Optional: pick your airlines under Airlines.
5. Optional: turn on the check-in email for a Sunday and Wednesday update.

Alerts come from "Flightwatch", so add it to your contacts if one lands in spam. Big sales don't happen every day, so quiet is normal.`;
}

// ---------- helpers ----------

async function readForm(request) {
  const type = request.headers.get("content-type") || "";
  return type.includes("form") ? await request.formData() : new FormData();
}

function code(v) {
  const c = (v || "").toString().trim().toUpperCase();
  return /^[A-Z]{3}$/.test(c) ? c : null;
}

function randomToken() {
  const b = new Uint8Array(18);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
