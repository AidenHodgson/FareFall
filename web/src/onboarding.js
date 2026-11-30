// Step-by-step sign-up at /start. One form; with JavaScript it shows one question at a time,
// without it everything shows at once and still works. Posts to /signup.
//   1 home airport (and nearby airports)   2 what kind of trips   3 when you can travel
//   4 airlines                              5 name and email
import PLACES_DATA from "../../data/places.json";
import { AIRLINES, CITY, NEARBY, SIGNUP_ORIGINS, regionOf } from "./data.js";
import { SCHOOLS, SCHOOL_KEYS } from "./schools.js";
import { esc, page, authSplit } from "./ui.js";

const VIBES = PLACES_DATA.vibes;
const NIGHTS = { us: [3, 5], canada: [3, 6], caribbean: [4, 7], latam: [4, 8], europe: [5, 10], asia: [7, 14], other: [7, 14] };

// Routes for the vibes someone picked: places matching more of their vibes first, up to `max`
export function vibeRoutes(origin, vibes, max = 30) {
  const scored = Object.entries(PLACES_DATA.places)
    .filter(([c]) => c !== origin)
    .map(([c, p], i) => [c, p.vibes.filter((v) => vibes.includes(v)).length, i])
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || a[2] - b[2]);
  return scored.slice(0, max).map(([c]) => [c, ...(NIGHTS[regionOf(c)] || NIGHTS.other)]);
}

export function startPage(url, signupsOpen) {
  const msg = url.searchParams.get("m");
  if (!signupsOpen) return page("Get started: Seatdip", `<h1>Sign-ups are closed for the moment</h1><p class="lede">Everything is still free to browse. <a href="/deals">See today's deals</a>.</p>`);
  const origins = [...SIGNUP_ORIGINS].sort((a, b) => (CITY[a] || a).localeCompare(CITY[b] || b));
  const body = `
    <div class="onboard">
      ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
      <div class="progress" aria-hidden="true"><i style="width:20%"></i></div>
      <form method="post" action="/signup" id="ob">
        <input type="hidden" name="flow" value="start">
        <section class="step" data-step="1">
          <p class="eyebrow">Step 1 of 5</p>
          <h1>Where do you fly from?</h1>
          <label>Home airport <select name="origin" id="origin">${origins.map((c) => `<option value="${c}"${c === "ATL" ? " selected" : ""}>${esc(CITY[c] || c)} (${c})</option>`).join("")}</select></label>
          <label class="inline" style="margin-top:12px"><input type="checkbox" name="nearby_on" value="1" checked>
            <span>Also check airports within about 4 hours' drive <span class="muted small" id="nearbyList"></span></span></label>
          <p class="muted small">Seatdip only tells you about a nearby airport when it's at least $150 cheaper than flying from home.</p>
        </section>
        <section class="step" data-step="2">
          <p class="eyebrow">Step 2 of 5</p>
          <h1>What kind of trips are you into?</h1>
          <p class="muted">Pick as many as you like. Seatdip picks routes that fit.</p>
          <div class="chips big">${Object.entries(VIBES).map(([k, n]) => `<label class="chip"><input type="checkbox" name="vibe" value="${k}"><span>${esc(n)}</span></label>`).join("")}</div>
          <p class="muted small">Skip this and you get a starter mix of Europe, Canada and Asia.</p>
        </section>
        <section class="step" data-step="3">
          <p class="eyebrow">Step 3 of 5</p>
          <h1>Are you in school?</h1>
          <p class="muted">Optional. Skip this and Seatdip watches all dates, like it does for everyone.</p>
          <label>School <select name="school" id="school"><option value="">Not in school, or skip</option>${SCHOOL_KEYS.map((k) => `<option value="${k}">${esc(SCHOOLS[k].full)}</option>`).join("")}</select></label>
          <div id="breakopts">
            <label class="inline" style="margin-top:12px"><input type="checkbox" name="breaks_only" value="1"> <span>Only tell me about trips that fit my school breaks</span></label>
            <p class="muted small">Picking a school also puts your breaks on the calendar and gets break dates checked on your routes.</p>
          </div>
        </section>
        <section class="step" data-step="4">
          <p class="eyebrow">Step 4 of 5</p>
          <h1>Any airlines you prefer?</h1>
          <p class="muted">Seatdip shows your airline first and still tells you about others where yours doesn't fly. Skip for any airline.</p>
          <div class="chips">${AIRLINES.slice(0, 12).map(([c, n]) => `<label class="chip"><input type="checkbox" name="airline" value="${c}"><span>${esc(n)}</span></label>`).join("")}</div>
        </section>
        <section class="step" data-step="5">
          <p class="eyebrow">Step 5 of 5</p>
          <h1>Where should alerts go?</h1>
          <label>First name <input name="name" required maxlength="40" autocomplete="given-name"></label>
          <label style="margin-top:10px">Email <input name="email" type="email" required maxlength="120" autocomplete="email"></label>
          <label class="inline" style="margin-top:12px"><input type="checkbox" name="digest" value="1" checked> <span>Also a short check-in Sunday and Wednesday mornings</span></label>
          <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
          <p class="muted small">No password. We email you a link to confirm, and it works as your login. <a href="/privacy">Privacy</a></p>
          <button class="big" type="submit">Start my alerts</button>
        </section>
        <div class="row between nowrap obnav">
          <button type="button" class="ghost" id="back">Back</button>
          <button type="button" id="next">Next</button>
        </div>
      </form>
      <p class="muted small" style="text-align:center;margin-top:18px">Already signed up? <a href="/signin">Sign in</a></p>
    </div>
    <script>
    (function(){var f=document.getElementById("ob"),steps=[].slice.call(f.querySelectorAll(".step")),i=0,bar=document.querySelector(".progress i"),
      back=document.getElementById("back"),next=document.getElementById("next"),near=${JSON.stringify(Object.fromEntries(Object.entries(NEARBY).map(([k, v]) => [k, v.filter(([, h]) => h <= 4).map(([c]) => CITY[c] || c)])))};
      function show(){steps.forEach(function(s,j){s.style.display=j===i?"block":"none"});bar.style.width=((i+1)*20)+"%";
        back.style.visibility=i?"visible":"hidden";next.style.display=i===steps.length-1?"none":"inline-block";window.scrollTo(0,0)}
      function nl(){var l=near[document.getElementById("origin").value]||[];document.getElementById("nearbyList").textContent=l.length?"("+l.join(", ")+")":"(none close by)"}
      document.getElementById("origin").onchange=nl;nl();
      var sc=document.getElementById("school"),bo=document.getElementById("breakopts");function sb(){bo.style.display=sc.value?"block":"none";if(!sc.value)bo.querySelector("input").checked=false}sc.onchange=sb;sb();
      next.onclick=function(){if(i<steps.length-1){i++;show()}};back.onclick=function(){if(i){i--;show()}};
      document.documentElement.classList.add("js");show()})();
    </script>`;
  return page("Get started: Seatdip", authSplit(body), { active: "signup", bare: true, description: "Set up free flight sale alerts in a minute." });
}
