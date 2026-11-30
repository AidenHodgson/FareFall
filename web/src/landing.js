// Landing page: what Flightwatch is, live deals, how it works, sign-up, FAQ.
import { bestPerRoute, fareCard, latestRows, sortFares } from "./board.js";
import { CITY, DEFAULT_ROUTES, PACKS, SIGNUP_ORIGINS } from "./data.js";
import { ago, esc, page } from "./ui.js";

export async function landingPage(env, url) {
  const { rows, checkedAt } = await latestRows(env);
  const fares = sortFares(bestPerRoute(rows), "deal");
  const sales = fares.filter((f) => f.sale);
  const top = (sales.length >= 3 ? sales : fares).slice(0, 6);
  const week = await env.DB.prepare(
    `SELECT (SELECT COUNT(*) FROM prices WHERE checked_at >= datetime('now', '-7 days')) AS fares,
            (SELECT COUNT(DISTINCT watch_id || depart_date) FROM alerts WHERE sent_at >= datetime('now', '-7 days')) AS deals,
            (SELECT value FROM settings WHERE key = 'signups_open') AS open`
  ).first();
  const open = week?.open !== "0";
  const msg = url.searchParams.get("m");
  const homes = SIGNUP_ORIGINS.map((c) => CITY[c] || c).join(", ");

  const body = `
    <section class="hero">
      <div class="eyebrow">Free flight sale alerts</div>
      <h1 class="display">Big flight sales from ${esc(homes)}, straight to your inbox.</h1>
      <p class="lede big">Flightwatch checks Google Flights several times a day across ${fares.length || DEFAULT_ROUTES.length}+ routes and only emails you when a fare drops way below normal. No ads, no spam, no paid plan.</p>
      <div class="row"><a class="btn big" href="#signup">Get free alerts</a><a class="btn big ghost" href="/fares">See today's fares</a></div>
      <div class="stats">
        <div><b>${fares.length || "-"}</b><span>routes watched</span></div>
        <div><b>${(week?.fares || 0).toLocaleString("en-US")}</b><span>fares checked this week</span></div>
        <div><b>${sales.length}</b><span>on sale right now</span></div>
      </div>
    </section>

    <div class="row between" style="margin-top:34px"><h2 style="margin:0">${sales.length >= 3 ? "On sale right now" : "Best fares right now"}</h2><a class="small" href="/fares">All ${fares.length} &rsaquo;</a></div>
    <p class="muted small" style="margin:4px 0 0">Updated ${ago(checkedAt)}. Compared to Google's typical price for the same trip.</p>
    <div class="fares">${top.map((f) => fareCard(f)).join("") || `<div class="card empty muted">The first check fills this in.</div>`}</div>

    <h2 style="margin-top:42px">How it works</h2>
    <div class="steps">
      <div class="card"><div class="num">1</div><b>Pick your routes</b><p class="muted">Start with ${DEFAULT_ROUTES.length} popular trips to Europe, Canada and Asia, then add beach trips, U.S. cities or any airport you want.</p></div>
      <div class="card"><div class="num">2</div><b>We watch the prices</b><p class="muted">Every few hours Flightwatch checks Google Flights across months of dates and compares each fare to Google's own typical price for that exact trip.</p></div>
      <div class="card"><div class="num">3</div><b>You hear about real sales</b><p class="muted">Only when a fare is below the usual range, at least 30% off and saves $150 or more. Each email shows when the sale runs and links every sale date.</p></div>
    </div>

    <h2 style="margin-top:42px">What you get</h2>
    <div class="features">
      <div><b>Real sales only</b><span class="muted">Big drops, not "kind of cheap." Most weeks are quiet, and that's the point.</span></div>
      <div><b>Your airlines</b><span class="muted">Only fly Delta? Pick it, and partners like KLM or Korean Air count too.</span></div>
      <div><b>Nonstop if you want</b><span class="muted">Skip the layovers on any route.</span></div>
      <div><b>Book or wait</b><span class="muted">Every route has a 60-day price chart and a plain call: good time to book, rising, or dropping.</span></div>
      <div><b>When the sale runs</b><span class="muted">"February only" or "most of spring," with a link for every date.</span></div>
      <div><b>A twice-a-week check-in</b><span class="muted">Optional. Proof it's working and the fares that came closest.</span></div>
    </div>

    <section id="signup" class="card signup">
      ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
      <h2 style="margin-top:0">Get free alerts</h2>
      ${open ? `
      <p class="muted" style="margin-top:0">We'll email you a link to confirm. That link is also how you get back to your page, so there's no password.</p>
      <form method="post" action="/signup" class="stack">
        <div class="row">
          <label>First name <input name="name" required maxlength="40" autocomplete="given-name"></label>
          <label>Email <input name="email" type="email" required maxlength="120" autocomplete="email"></label>
        </div>
        <label>Home airport <select name="origin">${SIGNUP_ORIGINS.map((c) => `<option value="${c}">${esc(CITY[c] || c)} (${c})</option>`).join("")}</select></label>
        <fieldset class="packs"><legend>Also watch <span class="muted small">(optional, you can change this later)</span></legend>
          ${Object.entries(PACKS).map(([k, p]) => `<label class="inline"><input type="checkbox" name="pack" value="${k}"> <span><b>${p.name}</b> <span class="muted small">${p.blurb}</span></span></label>`).join("")}
        </fieldset>
        <label class="inline"><input type="checkbox" name="digest" value="1" checked> Send me a short check-in Sunday and Wednesday mornings</label>
        <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
        <button class="big">Sign up free</button>
        <p class="muted small" style="margin:0">Home airports open right now: ${esc(homes)}. More coming.</p>
      </form>` : `<p class="muted">Sign-ups are closed for the moment. Check back soon.</p>`}
      <details class="lost"><summary class="small">Already signed up and lost your link?</summary>
        <form method="post" action="/link" class="row" style="margin-top:10px">
          <input name="email" type="email" required placeholder="you@example.com" style="flex:1;min-width:200px">
          <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
          <button class="ghost">Email me my link</button>
        </form></details>
    </section>

    <h2 style="margin-top:42px">Questions</h2>
    <div class="faq">
      <details><summary>Is it really free?</summary><p>Yes. It's a side project that runs on free tools. No ads, and your email is only used for Flightwatch.</p></details>
      <details><summary>How is this different from paid deal services?</summary><p>Services like Thrifty Traveler have people hunting deals, including points and mistake fares, for a yearly fee. Flightwatch is automatic: it watches the routes you pick and uses Google's own price data to spot big drops. It won't catch award (points) deals.</p></details>
      <details><summary>What counts as a sale?</summary><p>A fare below Google's usual price range for that exact trip, at least 30% under its typical price, and saving at least $150. You can make that stricter or looser per route.</p></details>
      <details><summary>How often does it check?</summary><p>About every 3 hours, across departure dates for the next several months. Sales can vanish within hours, so book quickly when you get one.</p></details>
      <details><summary>Do I book through Flightwatch?</summary><p>No. Every link opens Google Flights for those exact dates, and you book directly with the airline.</p></details>
      <details><summary>How do I stop the emails?</summary><p>Every email has a link to your page, where you can pause alerts or remove routes.</p></details>
    </div>`;
  return page("Flightwatch: free flight sale alerts", body, { wide: true, nav: `<a href="/fares">Fares</a><a href="#signup" class="on">Sign up</a>` });
}
