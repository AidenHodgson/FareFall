// Page shell, styles and small helpers.

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export const money = (n) => `$${Number(n).toLocaleString("en-US")}`;

export function niceDate(iso) {
  const d = new Date(iso + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

export function ago(utcText) {
  if (!utcText) return "never";
  const mins = Math.round((Date.now() - new Date(utcText.replace(" ", "T") + "Z").getTime()) / 60000);
  if (mins < 60) return `${Math.max(1, mins)} min ago`;
  const h = Math.round(mins / 60);
  if (h < 36) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function redirect(to) {
  return new Response(null, { status: 303, headers: { Location: to } });
}

// me: the signed-in person on this device (from the cookie), or null.
// active: which nav item to highlight: deals | fares | how | you | signup
export const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="15" fill="#1c1c1e"/><path fill="#f6f6f4" d="M50.6 14.2c1.6-1.6 1.7-4 .2-5.1-1.3-1-3.4-.7-4.9.8l-8.6 8.6-19.8-6.1c-.8-.2-1.7 0-2.3.6l-2 2c-.7.7-.5 1.9.4 2.4l15.4 9-8.2 8.4-5.9-1.3c-.6-.1-1.2.1-1.6.5l-1.5 1.5c-.6.6-.4 1.6.3 2l7.7 4 4 7.7c.4.7 1.4.9 2 .3l1.5-1.5c.4-.4.6-1 .5-1.6l-1.3-5.9 8.4-8.2 9 15.4c.5.9 1.7 1.1 2.4.4l2-2c.6-.6.8-1.5.6-2.3l-6.1-19.8z"/></svg>`;

const MOON = `<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9A7 7 0 0 1 12 3z" fill="currentColor"/></svg>`;
const MENU = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

// me: the signed-in person on this device (from the cookie), or null.
// active: which nav item to highlight: deals | fares | how | you | signin | signup
let CHAT_ON = false;
export function setChatOn(v) { CHAT_ON = !!v; }

export function page(title, body, { status = 200, wide = false, me = null, active = "", headers = {}, description = "" } = {}) {
  const items = [["deals", "/deals", "Deals"], ["fares", "/fares", "All fares"], ["finder", "/finder", "Trip finder"], ["calendar", "/calendar", "Calendar"]];
  const more = [["anywhere", "/anywhere", "Anywhere under a budget"], ["weekends", "/weekends", "Weekend trips"], ["breaks", "/breaks", "School breaks"], ["archive", "/archive", "Deal archive"],
    ["trends", "/trends", "Price trends"], ["guides", "/guides", "Guides"], ...(CHAT_ON ? [["chat", "/chat", "Ask Seatdip"]] : []), ["how", "/how", "How it works"]];
  const link = ([k, h, n]) => `<a href="${h}"${active === k ? ' class="on" aria-current="page"' : ""}>${n}</a>`;
  const account = me
    ? `<a class="btn small" href="/u/${me.token}">Your page</a>`
    : `<a class="signin${active === "signin" ? " on" : ""}" href="/signin">Sign in</a><a class="btn small" href="/start">Sign up free</a>`;
  const menuAccount = me
    ? `<a href="/u/${me.token}">Your page</a><a href="/u/${me.token}/routes">Your routes</a><a href="/u/${me.token}/settings">Settings</a><a href="/logout">Sign out</a>`
    : `<a href="/signin">Sign in</a><a href="/start">Sign up free</a>`;
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/favicon.svg">
<meta name="theme-color" content="#f6f6f4" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#121213" media="(prefers-color-scheme: dark)">
${description ? `<meta name="description" content="${esc(description)}"><meta property="og:description" content="${esc(description)}">` : ""}
<meta property="og:title" content="${esc(title)}"><meta property="og:site_name" content="Seatdip">
<title>${esc(title)}</title><style>${CSS}</style>
<script>try{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}catch(e){}
function flipTheme(){var d=document.documentElement,dark=d.dataset.theme?d.dataset.theme==="dark":matchMedia("(prefers-color-scheme: dark)").matches;d.dataset.theme=dark?"light":"dark";try{localStorage.setItem("theme",d.dataset.theme)}catch(e){}}</script></head>
<body><main class="${wide ? "wide" : ""}">
<header class="top">
  <a href="/" class="logo"><span class="mark">${FAVICON}</span>Seatdip</a>
  <nav class="links">${items.map(link).join("")}</nav>
  <div class="acct">${account}
    <button class="icon theme" onclick="flipTheme()" aria-label="Switch light or dark mode" title="Light or dark">${MOON}</button>
    <details class="menu"><summary class="icon" aria-label="Menu">${MENU}</summary>
      <div class="menu-panel">${items.map(link).join("")}<hr>${more.map(link).join("")}<hr>${menuAccount}<hr><button class="menu-theme" onclick="flipTheme()">Light or dark mode</button></div>
    </details>
  </div>
</header>
${body}
<footer class="muted small">
  <div class="foot-links"><a href="/deals">Deals</a><a href="/fares">All fares</a><a href="/calendar">Calendar</a><a href="/anywhere">Anywhere</a><a href="/weekends">Weekends</a><a href="/archive">Archive</a><a href="/guides">Guides</a><a href="/how">How it works</a>${me ? `<a href="/u/${me.token}">Your page</a><a href="/logout">Sign out</a>` : `<a href="/signin">Sign in</a><a href="/start">Sign up free</a>`}</div>
  Prices from Google Flights. Fares change fast, so check before you book. Free and
  open source on <a href="https://github.com/AidenHodgson/Seatdip">GitHub</a>. <a href="/privacy">Privacy</a></footer>
</main>
<script>document.addEventListener("click",function(e){var m=document.querySelector("details.menu");if(m&&m.open&&!m.contains(e.target))m.open=false});</script>
</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer", ...headers } });
}

const CSS = `
:root{--bg:#f6f6f4;--card:#ffffff;--ink:#1c1c1e;--muted:#6b6b70;--line:#e4e4e0;--soft:#efefec;--btn:#1c1c1e;--btn-ink:#ffffff;--link:#1c1c1e;--sale:#2e7d5b;--sale-soft:#e7f1ec;--warn:#9c6a12;--warn-soft:#f5eee0;--danger:#b4432f;--danger-soft:#f7e8e4;--band:#f3eee2;color-scheme:light}
:root[data-theme=dark]{--bg:#121213;--card:#1c1c1e;--ink:#f0f0ee;--muted:#a0a0a6;--line:#2e2e31;--soft:#262628;--btn:#f0f0ee;--btn-ink:#121213;--link:#f0f0ee;--sale:#6cc398;--sale-soft:#1d2e26;--warn:#dcb260;--warn-soft:#2e2718;--danger:#f08a74;--danger-soft:#33201b;--band:#2a261c;color-scheme:dark}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){--bg:#121213;--card:#1c1c1e;--ink:#f0f0ee;--muted:#a0a0a6;--line:#2e2e31;--soft:#262628;--btn:#f0f0ee;--btn-ink:#121213;--link:#f0f0ee;--sale:#6cc398;--sale-soft:#1d2e26;--warn:#dcb260;--warn-soft:#2e2718;--danger:#f08a74;--danger-soft:#33201b;--band:#2a261c;color-scheme:dark}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:600px;margin:0 auto;padding:16px 16px 48px}main.wide{max-width:980px}
a{color:var(--link);text-underline-offset:2px}
.top{display:flex;align-items:center;gap:14px;margin-bottom:20px;min-height:44px}
.logo{display:flex;align-items:center;gap:8px;font-weight:800;color:var(--ink);text-decoration:none;font-size:17px;letter-spacing:-.01em;white-space:nowrap}
.mark svg{width:26px;height:26px;display:block;border-radius:7px}
:root[data-theme=dark] .mark svg rect{fill:#f0f0ee}:root[data-theme=dark] .mark svg path{fill:#121213}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]) .mark svg rect{fill:#f0f0ee}:root:not([data-theme=light]) .mark svg path{fill:#121213}}
.links{display:flex;gap:2px;margin-left:8px}
.links a{font-size:14px;font-weight:600;color:var(--muted);text-decoration:none;padding:7px 11px;border-radius:999px;white-space:nowrap}
.links a:hover{color:var(--ink)}.links a.on{color:var(--ink);background:var(--soft)}
.acct{display:flex;align-items:center;gap:6px;margin-left:auto}
.signin{font-size:14px;font-weight:600;color:var(--ink);text-decoration:none;padding:7px 10px;white-space:nowrap}
.icon{background:transparent;border:1px solid var(--line);color:var(--ink);width:36px;height:36px;padding:0;border-radius:999px;display:flex;align-items:center;justify-content:center;cursor:pointer;list-style:none}
.icon::-webkit-details-marker{display:none}
.menu{position:relative;display:block}.menu[open] summary{background:var(--soft)}
.menu-panel{position:absolute;right:0;top:44px;z-index:20;min-width:220px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:6px;box-shadow:0 12px 30px rgba(0,0,0,.12);display:flex;flex-direction:column}
.menu-panel a,.menu-theme{display:block;padding:11px 12px;border-radius:9px;color:var(--ink);text-decoration:none;font-weight:600;font-size:15px;text-align:left;background:none;border:0;font:inherit;font-weight:600;cursor:pointer}
.menu-panel a:hover,.menu-theme:hover,.menu-panel a.on{background:var(--soft)}.menu-panel hr{border:0;border-top:1px solid var(--line);margin:4px 0}
@media (max-width:760px){.links,.theme{display:none}}
@media (max-width:420px){.signin{display:none}.logo{font-size:16px}}
h1{font-size:28px;line-height:1.15;margin:4px 0 6px;letter-spacing:-.02em}h2{font-size:18px;margin:30px 0 10px;letter-spacing:-.01em}
.lede{color:var(--muted);margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin:10px 0}
.muted{color:var(--muted)}.small{font-size:13px}.stack{display:flex;flex-direction:column;gap:12px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.between{justify-content:space-between}.nowrap{flex-wrap:nowrap}
label{display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:600}
label.inline{flex-direction:row;align-items:center;gap:8px;font-weight:500}
.row>label{flex:1;min-width:130px}
input,select{font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);width:100%}
input[type=checkbox],input[type=radio]{width:auto;margin:0;accent-color:var(--ink)}
.code{text-transform:uppercase}
button,.btn{font:inherit;font-weight:600;padding:10px 16px;border-radius:10px;border:1px solid var(--btn);background:var(--btn);color:var(--btn-ink);cursor:pointer;text-decoration:none;display:inline-block;text-align:center}
button.ghost,.btn.ghost{background:transparent;color:var(--ink);border-color:var(--line)}button.danger{border-color:var(--danger);color:var(--danger);background:transparent}
button.small,.btn.small{padding:6px 12px;font-size:13px}
.note{background:var(--soft);color:var(--ink);padding:10px 14px;border-radius:12px;margin:0 0 14px;font-weight:500}
footer{margin-top:48px;line-height:1.6;border-top:1px solid var(--line);padding-top:16px}
.foot-links{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:8px}.foot-links a{color:var(--ink);text-decoration:none;font-weight:600}

.subnav{display:flex;gap:4px;border-bottom:1px solid var(--line);margin:-6px 0 18px;overflow-x:auto}
.subnav a{padding:10px 12px;font-weight:600;font-size:15px;color:var(--muted);text-decoration:none;border-bottom:2px solid transparent;margin-bottom:-1px;white-space:nowrap}
.subnav a.on{color:var(--ink);border-bottom-color:var(--ink)}
.pill-status{font-weight:700;padding:2px 10px;border-radius:999px;font-size:13px}
.pill-status.on{background:var(--sale-soft);color:var(--sale)}.pill-status.off{background:var(--warn-soft);color:var(--warn)}
.looking dl{display:grid;grid-template-columns:110px 1fr;gap:10px 14px;margin:12px 0 0}.looking dt{color:var(--muted);font-size:14px}
.looking dd{margin:0;font-size:15px}.tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.tag{font-size:12px;font-weight:600;padding:3px 9px;border-radius:999px;background:var(--soft);color:var(--ink)}
@media (max-width:520px){.looking dl{grid-template-columns:1fr;gap:2px}.looking dd{margin-bottom:10px}}
.quick{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-top:26px}
.quick .card{margin:0;display:flex;flex-direction:column;gap:2px;text-decoration:none;color:var(--ink)}
.regions{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:12px}
.region{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;text-decoration:none;color:var(--ink);display:flex;flex-direction:column;gap:2px}
.region b{font-size:17px}.region .from{font-size:22px;font-weight:800;letter-spacing:-.02em}.region:hover{border-color:var(--muted)}
.feature-deal{margin-top:22px}
.hero-grid{display:grid;grid-template-columns:1.2fr 1fr;gap:28px;align-items:center}
@media (max-width:820px){.hero-grid{grid-template-columns:1fr}}
.signin-wrap{max-width:460px;margin:10px auto 0}
.list{padding-left:20px;line-height:1.7}.list li{margin:2px 0}
.nobadge{font-size:13px;color:var(--muted);margin-top:12px}
/* filters */
.pills{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none;margin:0 -16px;padding-left:16px;padding-right:16px}
.pills::-webkit-scrollbar{display:none}
.pill{white-space:nowrap;font-size:14px;font-weight:600;padding:7px 13px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);text-decoration:none}
.pill.on{background:var(--ink);border-color:var(--ink);color:var(--bg)}
.filters{display:flex;gap:8px;margin:10px 0 4px;align-items:center}.filters select{width:auto;flex:1;min-width:0;padding:8px 10px;font-size:14px}
.stat{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--muted);margin:2px 0 12px}
/* fare cards */
.fares{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px;margin-top:12px}
.fare{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;display:flex;flex-direction:column;gap:8px;text-decoration:none;color:var(--ink)}
.fare:hover{border-color:var(--muted)}
.fare .head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
.fare .to{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.fare .city{font-size:20px;font-weight:750;line-height:1.15}
.fare .price{font-size:24px;font-weight:800;text-align:right;line-height:1}
.fare .was{font-size:13px;color:var(--muted);text-decoration:line-through;text-align:right}
.fare .meta{font-size:13px;color:var(--muted);line-height:1.45}
.fare .go{font-size:14px;font-weight:600;color:var(--muted)}
.avgline{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;font-size:13px;color:var(--muted);border-top:1px solid var(--line);padding-top:8px}
.avgline b{color:var(--ink);font-size:14px}.avgline .save{margin-left:auto;font-weight:600;color:var(--sale)}
.avgline.big{margin-top:12px;font-size:14px}.avgline.big b{font-size:16px}
.badge{display:inline-block;white-space:nowrap;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--soft);color:var(--muted)}
.badge.sale{background:var(--sale-soft);color:var(--sale)}.badge.good{background:var(--warn-soft);color:var(--warn)}
.fare.sale{border-color:var(--sale)}.fare.sale .price{color:var(--sale)}
.empty{text-align:center;padding:28px 16px}
/* settings */
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{flex-direction:row;align-items:center;gap:6px;font-weight:500;border:1px solid var(--line);border-radius:999px;padding:6px 12px;background:var(--bg);font-size:14px}
.chip:has(input:checked){border-color:var(--ink);background:var(--soft)}
.routes{border:1px solid var(--line);border-radius:16px;background:var(--card);overflow:hidden;margin:10px 0}
.routes details{border-top:1px solid var(--line)}.routes details:first-child{border-top:0}
.routes summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px}
.routes summary::-webkit-details-marker{display:none}
.routes summary .chev{color:var(--muted);transition:transform .15s}.routes details[open] .chev{transform:rotate(90deg)}
.routes form{padding:0 16px 16px}.routes .paused{opacity:.55}
.group{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:700;padding:10px 16px 6px;background:var(--soft);border-top:1px solid var(--line)}
.group:first-child{border-top:0}
/* landing */
.hero{padding:18px 0 4px}.eyebrow{font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--muted)}
.display{font-size:clamp(32px,7vw,54px);line-height:1.04;letter-spacing:-.03em;margin:10px 0 14px;max-width:16ch}
.lede.big{font-size:18px;max-width:60ch}
.btn.big,button.big{padding:14px 22px;font-size:16px;border-radius:12px}
.stats{display:flex;gap:28px;flex-wrap:wrap;margin-top:26px}.stats div{display:flex;flex-direction:column}
.stats b{font-size:28px;letter-spacing:-.02em}.stats span{font-size:13px;color:var(--muted)}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.steps .card{margin:0}.steps p{margin:6px 0 0;font-size:15px}
.num{width:30px;height:30px;border-radius:999px;background:var(--btn);color:var(--btn-ink);display:flex;align-items:center;justify-content:center;font-weight:800;margin-bottom:10px}
.features{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px 24px}
.features div{display:flex;flex-direction:column;gap:2px}.features span{font-size:15px}
.signup{margin-top:42px;padding:22px}.packs{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:8px}
.packs legend{font-weight:600;font-size:14px;margin-bottom:6px;padding:0}
.hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.lost{margin-top:14px}.lost summary{cursor:pointer;color:var(--muted)}
.faq details{border-top:1px solid var(--line);padding:12px 0}.faq summary{cursor:pointer;font-weight:600}.faq p{color:var(--muted);margin:8px 0 0}
/* route page */
.bigprice{font-size:40px;font-weight:850;letter-spacing:-.02em;line-height:1.05}.bigprice.sale,.salecolor{color:var(--sale)}
.verdict{border-radius:14px;padding:12px 14px;margin:12px 0;background:var(--soft);font-size:15px}
.verdict.good{background:var(--sale-soft)}.verdict.good b{color:var(--sale)}
.verdict.wait{background:var(--warn-soft)}.verdict.wait b{color:var(--warn)}
.verdict.rising{background:var(--danger-soft)}.verdict.rising b{color:var(--danger)}
.chart{width:100%;height:auto;display:block}.chart .line{fill:none;stroke:var(--ink);stroke-width:2.5;stroke-linejoin:round}
.chart .area{fill:var(--soft);opacity:.8}.chart .dot{fill:var(--ink)}.chart .band{fill:var(--band)}
.chart .typ{stroke:var(--muted);stroke-dasharray:5 4}.chart .grid{stroke:var(--line)}.chart .lbl{font-size:12px;fill:var(--muted)}
.dates{padding:4px 16px}.daterow{display:flex;justify-content:space-between;gap:12px;padding:11px 0;border-top:1px solid var(--line);color:var(--ink);text-decoration:none}
.daterow:first-child{border-top:0}
.toggle{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.toggle:first-child{border-top:0;padding-top:0}.toggle:last-child{padding-bottom:0}

/* calendar */
.cal{margin:6px 0}.calhead,.calgrid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px}
.calhead span{font-size:12px;color:var(--muted);text-align:center;font-weight:600}
.cd{min-height:58px;border-radius:10px;background:var(--card);border:1px solid var(--line);padding:4px 5px;display:flex;flex-direction:column;gap:1px;text-decoration:none;color:var(--ink);overflow:hidden}
.cd.empty{background:transparent;border:0}.cd.past{opacity:.4}.cd .dn{font-size:12px;font-weight:700}
.cd .cp{font-size:12px;font-weight:700}.cd .ch,.cd .cb,.cd .cw{font-size:10px;line-height:1.2;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cd .cb{color:var(--ink);font-weight:700}.cd.t1{background:var(--sale-soft)}.cd.t1 .cp{color:var(--sale)}.cd.t3 .cp{color:var(--muted)}
.cd.brk{box-shadow:inset 0 -4px 0 var(--warn)}.cd.onsale{border-color:var(--sale)}.cd.sel{outline:2px solid var(--ink);outline-offset:1px}
a.cd:hover{border-color:var(--muted)}
.calmonths{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px}.calmonth b{display:block;margin-bottom:4px}
.calmonths .cd{min-height:44px}.calnav{margin:12px 0 6px}
.legend{display:flex;gap:14px;flex-wrap:wrap;margin:8px 0 14px}.legend span{display:flex;align-items:center;gap:6px}
.lg{display:inline-block;width:14px;height:14px;border-radius:4px;border:1px solid var(--line)}.lg.t1{background:var(--sale-soft)}
.lg.brk{box-shadow:inset 0 -4px 0 var(--warn)}.lg.sale{border-color:var(--sale);border-width:2px}
/* bars and weather */
.bars{display:flex;gap:6px;align-items:flex-end;height:170px}.bar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px}
.bar i{display:block;width:100%;background:var(--soft);border-radius:6px 6px 2px 2px}.bar.low i{background:var(--sale)}.bv{font-size:11px;color:var(--muted)}.bl{font-size:12px;color:var(--muted)}
.wx{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}.wx div{display:flex;flex-direction:column;align-items:center}.wx b{font-size:18px}
@media (max-width:520px){.wx{grid-template-columns:repeat(4,1fr)}.cd{min-height:50px;padding:3px}.cd .cp{font-size:11px}}
/* chat */
.chatlog{display:flex;flex-direction:column;gap:8px;margin:10px 0}.msg{max-width:85%;padding:10px 14px;border-radius:16px;white-space:pre-wrap;font-size:15px}
.msg.me{align-self:flex-end;background:var(--btn);color:var(--btn-ink)}.msg.bot{align-self:flex-start;background:var(--card);border:1px solid var(--line)}.msg.wait{opacity:.6}
.chatbox{display:flex;gap:8px;position:sticky;bottom:8px}.chatbox input{flex:1}
.codebox{font-size:28px;letter-spacing:.3em;text-align:center}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.chip{display:inline-flex;cursor:pointer}.chip input{position:absolute;opacity:0;pointer-events:none}
.chip span{padding:9px 14px;border:1px solid var(--line);border-radius:999px;background:var(--card);font-weight:600;font-size:15px;user-select:none}
.chip input:checked+span{background:var(--btn);color:var(--btn-ink);border-color:var(--btn)}.chip input:focus-visible+span{outline:2px solid var(--ink)}
.chips.big .chip span{padding:13px 18px;font-size:16px}
.onboard{max-width:560px;margin:0 auto}.onboard h1{margin:4px 0 14px}.onboard .step{margin-bottom:16px}
.progress{height:6px;border-radius:99px;background:var(--soft);overflow:hidden;margin:6px 0 22px}.progress i{display:block;height:100%;background:var(--sale);transition:width .25s}
.obnav{margin-top:10px}html:not(.js) .obnav{display:none}
`;
