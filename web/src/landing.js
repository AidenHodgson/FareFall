// Public pages: landing, deals, how it works. Browsing never needs an account.
import { bestPerRoute, fareCard, latestRows, sortFares } from "./board.js";
import { CITY, DEFAULT_ROUTES, PACKS, REGIONS, SIGNUP_ORIGINS } from "./data.js";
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
      <p class="muted" style="margin-top:0">Optional. Everything on this site is free to browse. An account just means Flightwatch emails you when a route you care about goes on sale. No password: we email you a link that works as your login.</p>
      <form method="post" action="/signup" class="stack">
        <div class="row">
          <label>First name <input name="name" required maxlength="40" autocomplete="given-name"></label>
          <label>Email <input name="email" type="email" required maxlength="120" autocomplete="email"></label>
        </div>
        <label>Home airport <select name="origin">${[...SIGNUP_ORIGINS].sort((a, b) => (CITY[a] || a).localeCompare(CITY[b] || b)).map((c) => `<option value="${c}"${c === "ATL" ? " selected" : ""}>${esc(CITY[c] || c)} (${c})</option>`).join("")}</select></label>
        <fieldset class="packs"><legend>You'll start with ${DEFAULT_ROUTES.length} routes to Europe, Canada and Asia. Also watch:</legend>
          ${Object.entries(PACKS).map(([k, p]) => `<label class="inline"><input type="checkbox" name="pack" value="${k}"> <span><b>${p.name}</b> <span class="muted small">${p.blurb}</span></span></label>`).join("")}
        </fieldset>
        <label class="inline"><input type="checkbox" name="digest" value="1" checked> Also send a short check-in Sunday and Wednesday mornings</label>
        <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
        <button class="big">Sign up free</button>
        <p class="muted small" style="margin:0">We only use your name and email to send your alerts. <a href="/privacy">Privacy</a></p>
        <p class="muted small" style="margin:0">${SIGNUP_ORIGINS.length} U.S. home airports. You can change everything later, including your home airport.</p>
      </form>` : `<p class="muted">Sign-ups are closed for the moment. Everything else is still free to browse.</p>`}

    </section>`;
}

export async function landingPage(env, url, me) {
  const { fares, checkedAt, sales } = await liveData(env);
  const week = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM prices WHERE checked_at >= datetime('now', '-7 days')) AS fares,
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
        <p class="lede big">Flightwatch checks Google Flights every few hours across ${fares.length} routes and months of dates, and compares every fare to its normal price. Browse it all free, no account needed. Sign up only if you want an email when a sale hits.</p>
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
  return page("Flightwatch: free flight sale alerts", body, {
    wide: true, me, active: "",
    description: "Free flight sale alerts. Flightwatch checks Google Flights every few hours and shows which fares are way below normal. Browse free, no account needed.",
  });
}

export async function dealsPage(env, url, me) {
  const { fares, checkedAt, sales } = await liveData(env);
  const region = url.searchParams.get("region") || "all";
  const origins = [...new Set(fares.map((f) => f.origin))].sort();
  const from = origins.includes((url.searchParams.get("from") || "").toUpperCase()) ? url.searchParams.get("from").toUpperCase() : "";
  const inRegion = (f) => (region === "all" || f.region === region) && (!from || f.origin === from);
  const close = fares.filter((f) => !f.sale && f.pct >= 15);
  const counts = {};
  for (const f of [...sales, ...close]) counts[f.region] = (counts[f.region] || 0) + 1;
  const pills = REGIONS.filter(([r]) => r === "all" || counts[r])
    .map(([r, n]) => `<a class="pill${r === region ? " on" : ""}" href="/deals?${new URLSearchParams({ ...(r === "all" ? {} : { region: r }), ...(from ? { from } : {}) })}">${n}</a>`).join("");
  const s = sales.filter(inRegion), c = close.filter(inRegion);
  const body = `
    <h1>Deals</h1>
    <p class="lede">Every route that's on sale right now, then the ones getting close. Updated ${ago(checkedAt)}. Tap a deal for its price history and every date.</p>
    <div class="pills">${pills}</div>
    ${origins.length > 1 ? `<form method="get" class="filters">${region !== "all" ? `<input type="hidden" name="region" value="${esc(region)}">` : ""}
      <select name="from" onchange="this.form.submit()" aria-label="From"><option value="">From anywhere</option>
      ${origins.map((o) => `<option value="${o}"${o === from ? " selected" : ""}>From ${esc(CITY[o] || o)}</option>`).join("")}</select></form>` : ""}
    <h2>On sale <span class="muted" style="font-weight:500">${s.length}</span></h2>
    <p class="muted small" style="margin-top:-4px">Below the usual range, at least 30% under the typical price, and $150+ saved.</p>
    ${s.length ? `<div class="fares">${s.map((f) => fareCard(f)).join("")}</div>` : `<div class="card empty muted">Nothing on sale here right now. Sales come and go fast, so check back.</div>`}
    <h2 style="margin-top:34px">Getting close <span class="muted" style="font-weight:500">${c.length}</span></h2>
    <p class="muted small" style="margin-top:-4px">15% or more under the typical price, but not a full sale.</p>
    ${c.length ? `<div class="fares">${c.map((f) => fareCard(f)).join("")}</div>` : `<div class="card empty muted">None right now.</div>`}
    ${me ? "" : `<div class="card" style="margin-top:28px;text-align:center"><b>Get these in your inbox</b>
      <p class="muted small" style="margin:6px 0 12px">Free. Only big sales on the routes you pick.</p><a class="btn" href="/#signup">Get free alerts</a></div>`}`;
  return page("Deals: Flightwatch", body, { wide: true, me, active: "deals", description: "Flights on sale right now, compared to Google's typical price." });
}

export function signinPage(url, me) {
  const msg = url.searchParams.get("m");
  const body = `
    <div class="signin-wrap">
      ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
      <h1>Sign in</h1>
      ${me ? `<p class="lede">You're signed in on this device as ${esc(me.name)}.</p><a class="btn big" href="/u/${me.token}">Go to your page</a>` : `
      <p class="lede">Flightwatch doesn't use passwords. Enter your email and we'll send your sign-in link. After you open it once, this device remembers you.</p>
      <form method="post" action="/link" class="card stack">
        <label>Email <input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
        <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
        <input type="hidden" name="from" value="signin">
        <button class="big">Email me my sign-in link</button>
      </form>
      <p class="muted small">Tip: every Flightwatch email has a "Your page" link that signs you in too.</p>
      <div class="card" style="margin-top:18px"><b>New here?</b> <span class="muted">Alerts are free and take 30 seconds.</span>
        <div style="margin-top:10px"><a class="btn" href="/#signup">Sign up free</a> <a class="btn ghost" href="/deals">Just browse deals</a></div></div>`}
    </div>`;
  return page("Sign in: Flightwatch", body, { me, active: "signin" });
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
    <h2>Your choices</h2>
    <ul class="list">
      <li><b>Pause or change alerts</b> anytime from your page.</li>
      <li><b>Delete your account</b> from Settings on your page. That removes your name, email, routes and history right away.</li>
      <li>Lost your link? <a href="/signin">Get it emailed again</a>.</li>
    </ul>
    <p class="muted small">Questions or a deletion request you can't do yourself? Reply to any Flightwatch email. Last updated November 29, 2026.</p>`;
  return page("Privacy: Flightwatch", body, { me, description: "What Flightwatch collects, why, and how to delete it." });
}

export async function aboutPage(env, me) {
  const { fares } = await liveData(env);
  const body = `
    <h1>How Flightwatch works</h1>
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
      <details><summary>How is this different from paid deal services?</summary><p>Services like Thrifty Traveler have people hunting deals, including points and mistake fares, for a yearly fee. Flightwatch is automatic and free. It watches set routes and uses Google's price data, and it won't catch award (points) deals.</p></details>
      <details><summary>Do I book through Flightwatch?</summary><p>No. Links open Google Flights for those exact dates, and you book directly with the airline.</p></details>
      <details><summary>How fresh are the prices?</summary><p>Checked about every 3 hours. Sale fares can disappear within hours, so check soon when you see one.</p></details>
      <details><summary>Which home airports work?</summary><p>${SIGNUP_ORIGINS.length} so far: ${SIGNUP_ORIGINS.map((c) => esc(CITY[c] || c)).join(", ")}. Pick yours when you sign up, and change it anytime in your settings.</p></details>
      <details><summary>How do I stop the emails?</summary><p>Every email links to your page, where you can pause alerts or remove routes.</p></details>
    </div>
    ${me ? "" : `<div class="card" style="margin-top:28px;text-align:center"><b>Ready for sale alerts?</b>
      <p class="muted small" style="margin:6px 0 12px">Free, takes 30 seconds, no password.</p><a class="btn" href="/#signup">Sign up free</a></div>`}`;
  return page("How it works: Flightwatch", body, { me, active: "how", description: "How Flightwatch finds big flight sales using Google's typical prices and 60-day history." });
}
