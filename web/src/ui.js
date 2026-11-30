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

export function page(title, body, { status = 200, nav = "", wide = false } = {}) {
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title><style>${CSS}</style></head>
<body><main class="${wide ? "wide" : ""}">
<header class="top"><a href="/" class="logo"><span class="plane">&#9992;</span> Flightwatch</a><nav>${nav}</nav></header>
${body}
<footer class="muted small">Prices from Google Flights. Fares change fast, so check before you book.
Open source on <a href="https://github.com/AidenHodgson/Flightwatch">GitHub</a>.</footer>
</main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "referrer-policy": "no-referrer" } });
}

const CSS = `
:root{--bg:#f6f5f2;--card:#fff;--ink:#16181d;--muted:#6b7078;--line:#e6e3dc;--soft:#f1efe9;--accent:#0b6e4f;--accent-soft:#e3f2eb;--warn:#9a6700;--warn-soft:#fbf1d9;--danger:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#111214;--card:#1b1c20;--ink:#eceae5;--muted:#9a9ea6;--line:#2b2d32;--soft:#24262b;--accent:#4cc49a;--accent-soft:#16352a;--warn:#e7b549;--warn-soft:#3a2e12;--danger:#f97066}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:600px;margin:0 auto;padding:16px 16px 48px}main.wide{max-width:980px}
a{color:var(--accent)}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:18px}
.logo{font-weight:800;color:var(--ink);text-decoration:none;font-size:17px;letter-spacing:-.01em}.plane{color:var(--accent)}
nav{display:flex;gap:6px}nav a{font-size:14px;font-weight:600;color:var(--muted);text-decoration:none;padding:6px 10px;border-radius:999px}
nav a.on{background:var(--ink);color:var(--bg)}
h1{font-size:28px;line-height:1.15;margin:4px 0 6px;letter-spacing:-.02em}h2{font-size:18px;margin:30px 0 10px;letter-spacing:-.01em}
.lede{color:var(--muted);margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin:10px 0}
.muted{color:var(--muted)}.small{font-size:13px}.stack{display:flex;flex-direction:column;gap:12px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.between{justify-content:space-between}.nowrap{flex-wrap:nowrap}
label{display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:600}
label.inline{flex-direction:row;align-items:center;gap:8px;font-weight:500}
.row>label{flex:1;min-width:130px}
input,select{font:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--ink);width:100%}
input[type=checkbox],input[type=radio]{width:auto;margin:0;accent-color:var(--accent)}
.code{text-transform:uppercase}
button,.btn{font:inherit;font-weight:600;padding:10px 16px;border-radius:10px;border:1px solid var(--accent);background:var(--accent);color:#fff;cursor:pointer;text-decoration:none;display:inline-block;text-align:center}
button.ghost,.btn.ghost{background:transparent;color:var(--accent)}button.danger{border-color:var(--danger);color:var(--danger);background:transparent}
button.small,.btn.small{padding:6px 12px;font-size:13px}
.note{background:var(--accent-soft);color:var(--ink);padding:10px 14px;border-radius:12px;margin:0 0 14px;font-weight:500}
footer{margin-top:40px;line-height:1.6}
/* filters */
.pills{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;scrollbar-width:none;margin:0 -16px;padding-left:16px;padding-right:16px}
.pills::-webkit-scrollbar{display:none}
.pill{white-space:nowrap;font-size:14px;font-weight:600;padding:7px 13px;border-radius:999px;border:1px solid var(--line);background:var(--card);color:var(--ink);text-decoration:none}
.pill.on{background:var(--ink);border-color:var(--ink);color:var(--bg)}
.filters{display:flex;gap:8px;margin:10px 0 4px;align-items:center}.filters select{width:auto;flex:1;padding:8px 10px;font-size:14px}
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
.fare .go{font-size:14px;font-weight:700;color:var(--accent)}
.badge{display:inline-block;white-space:nowrap;font-size:12px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--soft);color:var(--muted)}
.badge.sale{background:var(--accent-soft);color:var(--accent)}.badge.good{background:var(--warn-soft);color:var(--warn)}
.fare.sale{border-color:var(--accent)}.fare.sale .price{color:var(--accent)}
.empty{text-align:center;padding:28px 16px}
/* settings */
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{flex-direction:row;align-items:center;gap:6px;font-weight:500;border:1px solid var(--line);border-radius:999px;padding:6px 12px;background:var(--bg);font-size:14px}
.chip:has(input:checked){border-color:var(--accent);background:var(--accent-soft)}
.routes{border:1px solid var(--line);border-radius:16px;background:var(--card);overflow:hidden;margin:10px 0}
.routes details{border-top:1px solid var(--line)}.routes details:first-child{border-top:0}
.routes summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 16px}
.routes summary::-webkit-details-marker{display:none}
.routes summary .chev{color:var(--muted);transition:transform .15s}.routes details[open] .chev{transform:rotate(90deg)}
.routes form{padding:0 16px 16px}.routes .paused{opacity:.55}
.group{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:700;padding:10px 16px 6px;background:var(--soft);border-top:1px solid var(--line)}
.group:first-child{border-top:0}
/* landing */
.hero{padding:18px 0 4px}.eyebrow{font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--accent)}
.display{font-size:clamp(32px,7vw,54px);line-height:1.04;letter-spacing:-.03em;margin:10px 0 14px;max-width:16ch}
.lede.big{font-size:18px;max-width:60ch}
.btn.big,button.big{padding:14px 22px;font-size:16px;border-radius:12px}
.stats{display:flex;gap:28px;flex-wrap:wrap;margin-top:26px}.stats div{display:flex;flex-direction:column}
.stats b{font-size:28px;letter-spacing:-.02em}.stats span{font-size:13px;color:var(--muted)}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.steps .card{margin:0}.steps p{margin:6px 0 0;font-size:15px}
.num{width:30px;height:30px;border-radius:999px;background:var(--accent);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;margin-bottom:10px}
.features{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px 24px}
.features div{display:flex;flex-direction:column;gap:2px}.features span{font-size:15px}
.signup{margin-top:42px;padding:22px}.packs{border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:8px}
.packs legend{font-weight:600;font-size:14px;margin-bottom:6px;padding:0}
.hp{position:absolute;left:-9999px;width:1px;height:1px;opacity:0}
.lost{margin-top:14px}.lost summary{cursor:pointer;color:var(--muted)}
.faq details{border-top:1px solid var(--line);padding:12px 0}.faq summary{cursor:pointer;font-weight:600}.faq p{color:var(--muted);margin:8px 0 0}
/* route page */
.bigprice{font-size:40px;font-weight:850;letter-spacing:-.02em;line-height:1.05}.bigprice.sale,.salecolor{color:var(--accent)}
.verdict{border-radius:14px;padding:12px 14px;margin:12px 0;background:var(--soft);font-size:15px}
.verdict.good{background:var(--accent-soft)}.verdict.good b{color:var(--accent)}
.verdict.wait{background:var(--warn-soft)}.verdict.wait b{color:var(--warn)}
.verdict.rising{background:#fdecea}.verdict.rising b{color:var(--danger)}
@media (prefers-color-scheme:dark){.verdict.rising{background:#3a1a17}}
.chart{width:100%;height:auto;display:block}.chart .line{fill:none;stroke:var(--accent);stroke-width:2.5;stroke-linejoin:round}
.chart .area{fill:var(--accent-soft);opacity:.6}.chart .dot{fill:var(--accent)}.chart .band{fill:var(--warn-soft);opacity:.7}
.chart .typ{stroke:var(--muted);stroke-dasharray:5 4}.chart .grid{stroke:var(--line)}.chart .lbl{font-size:12px;fill:var(--muted)}
.dates{padding:4px 16px}.daterow{display:flex;justify-content:space-between;gap:12px;padding:11px 0;border-top:1px solid var(--line);color:var(--ink);text-decoration:none}
.daterow:first-child{border-top:0}
.toggle{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.toggle:first-child{border-top:0;padding-top:0}.toggle:last-child{padding-bottom:0}
`;
