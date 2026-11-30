// /claude: how to use Seatdip inside Claude (the MCP connector). Also the public docs page
// the Claude connector directory asks for.
import { esc, page } from "./ui.js";

export function claudePage(url, me) {
  const mcp = `${url.origin}/mcp`;
  const body = `
    <div class="claude-hero">
      <img src="/icon-512.png" alt="" width="72" height="72" style="border-radius:18px">
      <div><h1 style="margin:0">Seatdip in Claude</h1>
      <p class="lede" style="margin:6px 0 0">Ask Claude about fares in plain English. It reads the same prices Seatdip checks, and it can change your routes and alerts when you ask.</p></div>
    </div>

    <div class="two" style="margin-top:22px">
      <div class="card">
        <h2 style="margin-top:0">Add it in a minute</h2>
        <ol class="addsteps">
          <li>In Claude, open <b>Settings</b>, then <b>Connectors</b>, and choose <b>Add custom connector</b>.</li>
          <li>Name it <b>Seatdip</b> and paste this address:
            <div class="copyrow"><code id="mcpurl">${esc(mcp)}</code><button class="btn ghost small" type="button" id="copymcp">Copy</button></div></li>
          <li>Click <b>Connect</b>. Type the email you use for Seatdip, then the 6-digit code we send you.</li>
          <li>You're back in Claude. Ask away.</li>
        </ol>
        <p class="muted small">Works on claude.ai, the desktop app and the phone app. It stays connected as long as you use it at least once every 90 days.${me ? "" : ` No account yet? <a href="/start">Sign up free</a> first.`}</p>
      </div>
      <div class="card">
        <h2 style="margin-top:0">Things to ask</h2>
        <ul class="list asks">
          <li>"What's on sale from Atlanta right now?"</li>
          <li>"Find me a beach trip for UGA spring break under $500."</li>
          <li>"Is $640 to Lisbon a good price? Should I book or wait?"</li>
          <li>"Which days in March are cheapest to fly to Cancun?"</li>
          <li>"Watch Porto and Seville for me, 5 to 8 nights."</li>
          <li>"Tell me if anywhere in Europe drops under $500."</li>
        </ul>
      </div>
    </div>

    <div class="two" style="margin-top:16px">
      <div class="card">
        <h2 style="margin-top:0">What it can see and do</h2>
        <p><b>Fares, for anyone:</b> current deals, one route's price history and book-or-wait advice, a price calendar, weekend trips, the trip finder and school breaks.</p>
        <p><b>Your account:</b> your routes, booked trips and budget watches. It can add, change, pause and remove routes, watch a booked trip for a price drop, set budget alerts, and change your settings (emails, home airport, airlines, school).</p>
        <p class="muted small">It only changes your setup when you ask, and Claude checks with you before removing anything. It only quotes prices Seatdip has checked, and fares can change before you book.</p>
      </div>
      <div class="card">
        <h2 style="margin-top:0">Privacy</h2>
        <p>Signing in links Claude to your Seatdip account only. Claude sees what you'd see on your own Seatdip page, and nothing about other people. Seatdip doesn't get your Claude conversations, just the requests Claude sends to look up fares or change your setup.</p>
        <p>To disconnect, remove the connector in Claude's settings. More in our <a href="/privacy">privacy policy</a>. Questions: reply to any Seatdip email.</p>
      </div>
    </div>
    <script>(function(){var b=document.getElementById("copymcp");if(!b)return;b.onclick=function(){var t=document.getElementById("mcpurl").textContent;
      (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){window.sdToast&&sdToast("Copied")},function(){window.sdToast&&sdToast("Copy it by hand",1)})}})();</script>`;
  return page("Seatdip in Claude", body, { me, active: "claude", wide: true,
    description: "Use Seatdip inside Claude: ask about flight deals in plain English and manage your fare alerts." });
}
