// Sign in with a 6-digit email code. No passwords.
//   POST /signin/code     { email }         emails a code (only to existing accounts; same answer either way)
//   GET  /signin/code?e=  the "type your code" page
//   POST /signin/verify   { email, code }   signs this device in and opens their page
// The app uses the same two steps through /api/v1/auth/*.
import { dispatch } from "./github.js";
import { codeEmail, sendMail } from "./mail.js";
import { esc, page, redirect, authSplit } from "./ui.js";

const CODE_MINUTES = 15;
const MAX_TRIES = 5;
const CODES_PER_15_MIN = 3;

async function hash(env, userId, code) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${userId}:${code}:${env.ADMIN_KEY || "seatdip"}`));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sixDigits() {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return String(b[0] % 1000000).padStart(6, "0");
}

const clean = (e) => String(e || "").trim().toLowerCase().slice(0, 120);

// One account for Anthropic's connector reviewers: its email gets a fixed code instead of an email.
// Stored in settings as review_login = {"email": "...", "hash": sha256 hex of the code}. Unset = off.
async function reviewLogin(env, email) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'review_login'").first().catch(() => null);
  if (!row?.value) return null;
  try {
    const r = JSON.parse(row.value);
    return r.email && r.hash && clean(r.email) === clean(email) ? r : null;
  } catch { return null; }
}

async function sha256hex(text) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Returns true when a code went out (or was rate limited quietly). Never says whether the email exists.
export async function sendCode(env, ctx, email) {
  if (await reviewLogin(env, email)) return;
  const u = await env.DB.prepare("SELECT id, name, email FROM users WHERE email = ?").bind(clean(email)).first();
  if (!u) return;
  const recent = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM login_codes WHERE user_id = ? AND created_at >= datetime('now', '-${CODE_MINUTES} minutes')`).bind(u.id).first();
  if (recent.n >= CODES_PER_15_MIN) return;
  const code = sixDigits();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO login_codes (user_id, code_hash) VALUES (?, ?)").bind(u.id, await hash(env, u.id, code)),
    env.DB.prepare("DELETE FROM login_codes WHERE created_at < datetime('now', '-1 day')"),
  ]);
  // Straight to Gmail (a few seconds); the GitHub email job is the backup (about a minute)
  const m = codeEmail(u.name, code);
  if (await sendMail(env, u.email, m.subject, m.html, m.text)) return;
  await env.DB.prepare("INSERT INTO outbox (kind, user_id) VALUES (?, ?)").bind(`code:${code}`, u.id).run();
  ctx.waitUntil(dispatch(env, "send-emails.yml").then((r) => r.ok || console.log("dispatch failed", r.error)));
}

// The user row on success, or a reason string
export async function checkCode(env, email, code) {
  const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(clean(email)).first();
  const c = String(code || "").replace(/\D/g, "");
  if (!u || c.length !== 6) return "That code didn't work. Check it and try again.";
  const review = await reviewLogin(env, u.email);
  if (review) {
    // A fixed code can be guessed, so 10 wrong tries locks it for an hour
    const f = await env.DB.prepare("SELECT value, updated_at FROM settings WHERE key = 'review_fails' AND updated_at >= datetime('now', '-1 hour')").first();
    const fails = parseInt(f?.value || "0", 10);
    if (fails >= 10) return "Too many tries. Wait an hour and try again.";
    if ((await sha256hex(c)) === review.hash) return u;
    await env.DB.prepare(`INSERT INTO settings (key, value, updated_at) VALUES ('review_fails', ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`).bind(String(fails + 1)).run();
    return "That code didn't work. Check it and try again.";
  }
  const row = await env.DB.prepare(
    `SELECT * FROM login_codes WHERE user_id = ? AND used = 0 AND created_at >= datetime('now', '-${CODE_MINUTES} minutes')
     ORDER BY id DESC LIMIT 1`).bind(u.id).first();
  if (!row) return "That code expired. Get a new one.";
  if (row.tries >= MAX_TRIES) return "Too many tries. Get a new code.";
  if (row.code_hash !== await hash(env, u.id, c)) {
    await env.DB.prepare("UPDATE login_codes SET tries = tries + 1 WHERE id = ?").bind(row.id).run();
    return "That code didn't work. Check it and try again.";
  }
  await env.DB.batch([
    env.DB.prepare("UPDATE login_codes SET used = 1 WHERE user_id = ?").bind(u.id),
    env.DB.prepare("UPDATE users SET confirmed = 1 WHERE id = ?").bind(u.id),
  ]);
  return u;
}

export function signinPage(url, me) {
  const msg = url.searchParams.get("m");
  const body = `
    <div class="signin-wrap">
      ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
      <h1>Sign in</h1>
      ${me ? `<p class="lede">You're signed in on this device as ${esc(me.name)}.</p><a class="btn big" href="/u/${me.token}">Go to your page</a>` : `
      <p class="lede">No passwords. Enter your email and we'll send a 6-digit code.</p>
      <form method="post" action="/signin/code" class="card stack">
        <label>Email <input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
        <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
        <button class="big">Email me a code</button>
      </form>
      <details class="lost"><summary>Rather have a link?</summary>
        <form method="post" action="/link" class="stack" style="margin-top:10px">
          <label>Email <input name="email" type="email" required autocomplete="email"></label>
          <input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
          <input type="hidden" name="from" value="signin">
          <button class="ghost">Email me my sign-in link</button>
        </form></details>
      <div class="card" style="margin-top:18px"><b>New here?</b> <span class="muted">Alerts are free and take 30 seconds.</span>
        <div style="margin-top:10px"><a class="btn" href="/start">Sign up free</a> <a class="btn ghost" href="/deals">Just browse deals</a></div></div>`}
    </div>`;
  return page("Sign in: Seatdip", authSplit(body), { me, active: "signin", bare: true });
}

export function codePage(url) {
  const email = clean(url.searchParams.get("e"));
  const msg = url.searchParams.get("m");
  const body = `
    <div class="signin-wrap">
      ${msg ? `<div class="note">${esc(msg)}</div>` : ""}
      <h1>Check your email</h1>
      <p class="lede">If ${esc(email || "that email")} has an account, a 6-digit code is on its way. It usually arrives within a few seconds and works for 15 minutes.</p>
      <form method="post" action="/signin/verify" class="card stack">
        <input type="hidden" name="email" value="${esc(email)}">
        <label>Code <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required placeholder="123456" class="codebox" autofocus></label>
        <button class="big">Sign in</button>
      </form>
      <p class="muted small">Nothing yet? Check spam, or <a href="/signin">send a new code</a>.</p>
    </div>`;
  return page("Enter your code: Seatdip", authSplit(body), { active: "signin", bare: true });
}

export async function handleCodeStart(request, env, ctx, form) {
  const email = clean(form.get("email"));
  if (!form.get("website") && email.includes("@")) await sendCode(env, ctx, email);
  return redirect(`/signin/code?e=${encodeURIComponent(email)}`);
}

export async function handleCodeVerify(env, form) {
  const email = clean(form.get("email"));
  const r = await checkCode(env, email, form.get("code"));
  if (typeof r === "string") return redirect(`/signin/code?e=${encodeURIComponent(email)}&m=${encodeURIComponent(r)}`);
  return new Response(null, { status: 303, headers: {
    Location: `/u/${r.token}`,
    "Set-Cookie": `fw=${r.token}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax` } });
}
