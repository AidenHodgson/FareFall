// Public pages: landing, deals, how it works. Browsing never needs an account.
import { bestPerRoute, fareCard, latestRows, sortFares } from "./board.js";
import { CITY, DEFAULT_ROUTES, PACKS, REGIONS, SIGNUP_ORIGINS, airlineName } from "./data.js";
import { ago, esc, money, page } from "./ui.js";

async function liveData(env) {
  const { rows, checkedAt } = await latestRows(env);
  const fares = sortFares(bestPerRoute(rows), "deal");
  return { fares, checkedAt, sales: fares.filter((f) => f.sale) };
}

function regionTiles(fares) {
  const names = Object.fromEntries(REGIONS);
  const by = {};
  for (const f of fares) (by[f.region] ||= []).push(f);
  return Object.entries(by).sort((a, b) => b[1].length - a[1].length).map(([r, list]) => {
    const low = Math.min(...list.map((f) => f.price));
    const sale = list.filter((f) => f.sale).length;
    return `<a class="region" href="/fares?region=${r}&sort=price"><b>${names[r] || r}</b>
      <span class="muted small">Round trips from</span><span class="from">${money(low)}</span>
      <span class="small ${sale ? "salecolor" : "muted"}">${sale ? `${sale} on sale` : `${list.length} routes`}</span></a>`;
  }).join("");
}

function signupBlock(open, msg) {
  return `<section id="signup" class="card signup">
      ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
      <div class="row between"><h2 style="margin:0">Get free sale alerts</h2><a class="small" href="/signin">Already signed up? Sign in</a></div>
      ${open ? `
      <p class="muted" style="margin-top:0">Optional. Everything on this site is free to browse. An account just means Seatdip emails you when a trip you'd take goes on sale. Five quick questions, no password.</p>
      <div class="row"><a class="btn big" href="/start">Get started, it takes a minute</a><a class="btn ghost big" href="/finder">Or try the trip finder</a></div>` : `<p class="muted">Sign-ups are closed for the moment. Everything else is still free to browse.</p>`}

    </section>`;
}

export async function landingPage(env, url, me) {
  const { fares, checkedAt, sales } = await liveData(env);
  // Fares checked this week, from the id range instead of counting rows (a COUNT read the whole
  // week of prices on every visit). Ids only go up, so newest id minus the first id this week is close.
  const week = await env.DB.prepare(
    `SELECT (SELECT MAX(id) FROM prices) - (SELECT id FROM prices WHERE checked_at >= datetime('now', '-7 days')
              ORDER BY checked_at LIMIT 1) + 1 AS fares,
            (SELECT value FROM settings WHERE key = 'signups_open') AS open`
  ).first();
  const feature = sales[0] || fares[0];
  const preview = (sales.length >= 3 ? sales : fares).slice(1, 7);
  const origins = [...new Set(fares.map((f) => f.origin))];
  const from = origins.length === 1 ? (CITY[origins[0]] || origins[0]) : `${origins.length} U.S. cities`;

  const body = `
    ${me ? `<div class="note row between"><span>Welcome back, ${esc(me.name)}.</span><a href="/u/${me.token}">Go to your page &rsaquo;</a></div>` : ""}
    <section class="hero hero-grid">
      <div>
        <div class="eyebrow">Free flight sale alerts &middot; ${SIGNUP_ORIGINS.length} home airports</div>
        <h1 class="display">Catch the big flight sales without hunting for them.</h1>
        <p class="lede big">Seatdip checks Google Flights every few hours across ${fares.length} routes and months of dates, and compares every fare to its normal price. Browse it all free, no account needed. Sign up only if you want an email when a sale hits.</p>
        <div class="row"><a class="btn big" href="/deals">See today's deals</a><a class="btn big ghost" href="#signup">Get free alerts</a></div>
        ${me ? "" : `<p class="muted small" style="margin:10px 0 0">Already have alerts? <a href="/signin">Sign in</a></p>`}
        <div class="stats">
          <div><b>${sales.length}</b><span>on sale right now</span></div>
          <div><b>${fares.length}</b><span>routes watched</span></div>
          <div><b>${(week?.fares || 0).toLocaleString("en-US")}</b><span>fares checked this week</span></div>
        </div>
      </div>
      ${feature ? `<div><div class="muted small" style="margin-bottom:6px">${feature.sale ? "Biggest sale right now" : "Best deal right now"} from ${esc(from)} &middot; updated ${ago(checkedAt)}</div>${fareCard(feature)}</div>` : ""}
    </section>

    <h2 style="margin-top:44px">Browse by region</h2>
    <div class="regions">${regionTiles(fares)}</div>

    <div class="row between" style="margin-top:40px"><h2 style="margin:0">${sales.length >= 3 ? "More on sale" : "More good fares"}</h2><a class="small" href="/deals">All deals &rsaquo;</a></div>
    <div class="fares">${preview.map((f) => fareCard(f)).join("")}</div>

    <h2 style="margin-top:44px">How it works</h2>
    <div class="steps">
      <div class="card"><div class="num">1</div><b>Watching ${fares.length} routes</b><p class="muted">Europe, Asia, Canada, beaches and more, across departure dates for the next several months.</p></div>
      <div class="card"><div class="num">2</div><b>Compared to normal</b><p class="muted">Each fare is checked against Google's typical price and 60-day history for that exact trip.</p></div>
      <div class="card"><div class="num">3</div><b>Only real sales</b><p class="muted">Below the usual range, 30%+ off and $150+ saved. That's the bar for an email.</p></div>
    </div>
    <p style="margin-top:12px"><a href="/how">More on how it works &rsaquo;</a></p>

    ${me ? "" : signupBlock(week?.open !== "0", url.searchParams.get("m"))}`;
  return page("Seatdip: free flight sale alerts", body, {
    wide: true, me, active: "",
    description: "Free flight sale alerts. Seatdip checks Google Flights every few hours and shows which fares are way below normal. Browse free, no account needed.",
  });
}

export async function dealsPage(env, url, me) {
  const { fares, checkedAt, sales } = await liveData(env);
  const region = url.searchParams.get("region") || "all";
  const origins = [...new Set(fares.map((f) => f.origin))].sort();
  // Signed in: start on your home airport. "from=any" shows every airport.
  const fromQ = (url.searchParams.get("from") || "").toUpperCase();
  const mine = me && fromQ !== "ANY" && !fromQ ? (await env.DB.prepare("SELECT origin, COUNT(*) AS n FROM watches WHERE user_id = ? GROUP BY origin ORDER BY n DESC LIMIT 1").bind(me.id).first())?.origin : null;
  const from = origins.includes(fromQ) ? fromQ : origins.includes(mine) ? mine : "";
  const inRegion = (f) => (region === "all" || f.region === region) && (!from || f.origin === from);
  const close = fares.filter((f) => !f.sale && f.pct >= 15);
  const counts = {};
  for (const f of [...sales, ...close]) counts[f.region] = (counts[f.region] || 0) + 1;
  const pills = REGIONS.filter(([r]) => r === "all" || counts[r])
    .map(([r, n]) => `<a class="pill${r === region ? " on" : ""}" href="/deals?${new URLSearchParams({ ...(r === "all" ? {} : { region: r }), ...(from ? { from } : me ? { from: "any" } : {}), ...(url.searchParams.get("view") === "list" ? { view: "list" } : {}) })}">${n}</a>`).join("");
  const s = sales.filter(inRegion), c = close.filter(inRegion);
  const view = url.searchParams.get("view") === "list" ? "list" : "cards";
  const q = (v) => `/deals?${new URLSearchParams({ ...(region === "all" ? {} : { region }), ...(from ? { from } : me ? { from: "any" } : {}), ...(v === "list" ? { view: "list" } : {}) })}`;
  const short = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const table = (list) => `<div class="card dealtable"><div class="dt head"><span>Route</span><span>Leave</span><span>Airline</span><span>Price</span><span>Usual range</span><span style="text-align:right">vs typical</span></div>
    ${list.map((f) => `<a class="dt" href="/r/${f.origin}-${f.destination}"><span><b>${esc(CITY[f.destination] || f.destination)}</b> <span class="muted">${f.origin} &rarr; ${f.destination}</span></span>
      <span>${short(f.depart)}, ${Math.round((new Date(f.ret) - new Date(f.depart)) / 864e5)} nights</span><span>${esc(f.carrier.slice(0, 2).map(airlineName).join(" + ") || "")}</span>
      <span><b class="${f.sale ? "salecolor" : ""}">${money(f.price)}</b> ${f.typical > f.price ? `<s class="muted small">${money(f.typical)}</s>` : ""}</span>
      <span class="muted">${f.rangeLow ? `${money(f.rangeLow)} to ${money(f.rangeHigh)}` : ""}</span>
      <span style="text-align:right"><span class="badge${f.sale ? " sale" : ""}">${f.pct != null ? `-${f.pct}%` : ""}</span></span></a>`).join("")}</div>`;
  const show = (list) => view === "list" ? table(list) : `<div class="fares">${list.map((f) => fareCard(f)).join("")}</div>`;
  const body = `
    <section class="glass panel" style="border-radius:26px;padding:18px 24px;margin-bottom:16px">
      <div class="row between"><div><div class="small muted">Deals &middot; ${from ? `from ${esc(CITY[from] || from)}` : "from every airport"} &middot; updated ${ago(checkedAt)}</div>
        <h1 style="font-size:24px;margin:4px 0 0">${s.length} routes on sale${s[0] ? `. ${esc(CITY[s[0].destination] || s[0].destination)} has the biggest drop at ${s[0].pct}% under normal.` : " right now."}</h1></div>
        <div class="row" style="gap:6px"><a class="pill${view === "cards" ? " on" : ""}" href="${q("cards")}">Cards</a><a class="pill${view === "list" ? " on" : ""}" href="${q("list")}">List</a></div></div>
    </section>
    <div class="pills">${pills}</div>
    ${origins.length > 1 ? `<form method="get" class="filters">${region !== "all" ? `<input type="hidden" name="region" value="${esc(region)}">` : ""}
      ${view === "list" ? `<input type="hidden" name="view" value="list">` : ""}<select name="from" onchange="this.form.submit()" aria-label="From"><option value="any">From anywhere</option>
      ${origins.map((o) => `<option value="${o}"${o === from ? " selected" : ""}>From ${esc(CITY[o] || o)}</option>`).join("")}</select></form>` : ""}
    <h2>On sale <span class="muted" style="font-weight:500">${s.length}</span></h2>
    <p class="muted small" style="margin-top:-4px">Below the usual range, at least 30% under the typical price, and $150+ saved.</p>
    ${s.length ? show(s) : `<div class="card empty muted">Nothing on sale here right now. Sales come and go fast, so check back.</div>`}
    <h2 style="margin-top:34px">Getting close <span class="muted" style="font-weight:500">${c.length}</span></h2>
    <p class="muted small" style="margin-top:-4px">15% or more under the typical price, but not a full sale.</p>
    ${c.length ? show(c) : `<div class="card empty muted">None right now.</div>`}
    ${me ? "" : `<div class="card" style="margin-top:28px;text-align:center"><b>Get these in your inbox</b>
      <p class="muted small" style="margin:6px 0 12px">Free. Only big sales on the routes you pick.</p><a class="btn" href="/start">Get free alerts</a></div>`}`;
  return page("Deals: Seatdip", body, { wide: true, me, active: "deals", description: "Flights on sale right now, compared to Google's typical price." });
}

export function signinPage(url, me) {
  const msg = url.searchParams.get("m");
  const body = `
    <div class="signin-wrap">
      ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
      <h1>Sign in</h1>
      ${me ? `<p class="lede">You're signed in on this device as ${esc(me.name)}.</p><a class="btn big" href="/u/${me.token}">Go to your page</a>` : `
      <p class="lede">Seatdip doesn't use passwords. Enter your email and we'll send your sign-in link. After you open it once, this device remembers you.</p>
      <form method="post" action="/link" class="card stack">
        <label>Email <input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
        <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
        <input type="hidden" name="from" value="signin">
        <button class="big">Email me my sign-in link</button>
      </form>
      <p class="muted small">Tip: every Seatdip email has a "Your page" link that signs you in too.</p>
      <div class="card" style="margin-top:18px"><b>New here?</b> <span class="muted">Alerts are free and take 30 seconds.</span>
        <div style="margin-top:10px"><a class="btn" href="/start">Sign up free</a> <a class="btn ghost" href="/deals">Just browse deals</a></div></div>`}
    </div>`;
  return page("Sign in: Seatdip", body, { me, active: "signin" });
}

export function privacyPage(me) {
  const body = `
    <h1>Privacy</h1>
    <p class="lede">Short version: we keep the least we can, use it only to send you flight sales, and you can delete it anytime.</p>
    <h2>What we collect</h2>
    <ul class="list">
      <li><b>Your first name and email</b>, so we can send your alerts and greet you.</li>
      <li><b>Your settings</b>: home airport, routes, airlines and alert preferences.</li>
      <li><b>A record of sale emails sent to you</b>, so you don't get the same deal twice.</li>
      <li><b>A sign-in cookie</b> on your device after you open your private link, so the site remembers you. It holds your link's code and nothing else.</li>
      <li><b>When you sign up</b>, a one-way scrambled version of your IP address, kept to stop spam sign-ups. We can't turn it back into your address.</li>
    </ul>
    <h2>What we don't do</h2>
    <ul class="list">
      <li>No ads, no tracking pixels, no analytics on you.</li>
      <li>We never sell or share your information.</li>
      <li>No passwords to leak: your private link is your login.</li>
    </ul>
    <h2>Who handles it</h2>
    <p>Your account lives in a Cloudflare database. Emails are sent through Gmail. Price checks run on GitHub. Fare data comes from Google Flights. Each of these companies handles data under its own privacy policy.</p>
    <h2>Seatdip in Claude</h2>
    <p>If you <a href="/claude">connect Seatdip to Claude</a>, you sign in with your email and a code. Claude can then read your Seatdip routes, trips and settings and change them when you ask. We get only the requests Claude sends to look up fares or change your setup, never your conversations. The sign-in is stored with Cloudflare and you can remove it anytime from Claude's settings. Claude itself is run by Anthropic under its own privacy policy.</p>
    <h2>Your choices</h2>
    <ul class="list">
      <li><b>Pause or change alerts</b> anytime from your page.</li>
      <li><b>Delete your account</b> from Settings on your page. That removes your name, email, routes and history right away.</li>
      <li>Lost your link? <a href="/signin">Get it emailed again</a>.</li>
    </ul>
    <p class="muted small">Questions or a deletion request you can't do yourself? Reply to any Seatdip email. Last updated November 30, 2026.</p>`;
  return page("Privacy: Seatdip", body, { me, description: "What Seatdip collects, why, and how to delete it." });
}

export async function aboutPage(env, me) {
  const { fares } = await liveData(env);
  const body = `
    <h1>How Seatdip works</h1>
    <p class="lede">A free, automatic way to catch big flight sales. Built as a side project, open source, no ads.</p>

    <h2>What it watches</h2>
    <p>${fares.length} round-trip routes right now: Europe, Asia, Canada, beaches, U.S. cities and farther away. For each route it checks a departure date about every 10 days across the next 6 months, and rotates between short, medium and long trips so every trip length gets covered.</p>

    <h2>How it decides what's a sale</h2>
    <p>Every Google Flights search comes with Google's own read on that exact trip: a typical price, a usual price range and 60 days of price history. A fare counts as a sale only when it's:</p>
    <ul class="list">
      <li>below the usual price range,</li>
      <li>at least 30% under the typical price, and</li>
      <li>at least $150 cheaper than typical.</li>
    </ul>
    <p>That bar is high on purpose. Most weeks are quiet, so when you get an email it means something.</p>

    <h2>Book now or wait</h2>
    <p>Every route page shows the 60-day price chart for the cheapest dates and a plain call: lowest in 60 days, good time to book, prices rising, dropping lately, or steady. It also shows the average price of every date checked, so you can see how far below normal a sale really is.</p>

    <h2>What you get with a free account</h2>
    <ul class="list">
      <li>An email when one of your routes goes on sale, with when the sale runs and a link for every sale date.</li>
      <li>Pick your routes, airlines (partners count too), nonstop only, trip lengths and how big a drop counts.</li>
      <li>Nearby airports: also watch from airports you'd drive to (like Nashville or Charlotte from Atlanta), and only hear about them when the savings are worth the drive.</li>
      <li>An optional check-in Sunday and Wednesday mornings with the fares that came closest.</li>
      <li>No password. Your private link is your login, and you can have it emailed again anytime.</li>
    </ul>

    <h2>Questions</h2>
    <div class="faq">
      <details><summary>Do I need an account?</summary><p>No. Deals, all fares and every route page are free to browse. An account only adds email alerts.</p></details>
      <details><summary>How is this different from paid deal services?</summary><p>Services like Thrifty Traveler have people hunting deals, including points and mistake fares, for a yearly fee. Seatdip is automatic and free. It watches set routes and uses Google's price data, and it won't catch award (points) deals.</p></details>
      <details><summary>Do I book through Seatdip?</summary><p>No. Links open Google Flights for those exact dates, and you book directly with the airline.</p></details>
      <details><summary>How fresh are the prices?</summary><p>Checked about every 3 hours. Sale fares can disappear within hours, so check soon when you see one.</p></details>
      <details><summary>Which home airports work?</summary><p>${SIGNUP_ORIGINS.length} so far: ${SIGNUP_ORIGINS.map((c) => esc(CITY[c] || c)).join(", ")}. Pick yours when you sign up, and change it anytime in your settings.</p></details>
      <details><summary>How do I stop the emails?</summary><p>Every email links to your page, where you can pause alerts or remove routes.</p></details>
    </div>
    ${me ? "" : `<div class="card" style="margin-top:28px;text-align:center"><b>Ready for sale alerts?</b>
      <p class="muted small" style="margin:6px 0 12px">Free, takes 30 seconds, no password.</p><a class="btn" href="/start">Sign up free</a></div>`}`;
  return page("How it works: Seatdip", body, { me, active: "how", description: "How Seatdip finds big flight sales using Google's typical prices and 60-day history." });
}
