// Sign-in for the Seatdip connector in Claude (workers-oauth-provider, grants kept in OAUTH_KV).
//
// The provider sits in front of the whole Worker. It answers the OAuth endpoints itself
// (/.well-known/*, /oauth/token, /oauth/register), checks the access token on /mcp, and passes
// every other request to the normal site untouched. The one page it needs from us is /authorize:
// type your email, get the same 6-digit code as the website, approve. Each grant belongs to one
// Seatdip user, and the MCP tools act as that user (ctx.props.userId).
import OAuthProvider, { AuthorizationError, CimdFetchError } from "@cloudflare/workers-oauth-provider";
import { checkCode, sendCode } from "./auth.js";
import { handleMcp } from "./mcp.js";

export const SCOPE = "seatdip";
const DAY = 86400;

// The resource URL must match the address Claude was given exactly, so one provider per origin.
const providers = new Map();

export function providerFor(origin, app) {
  let p = providers.get(origin);
  if (!p) {
    p = new OAuthProvider({
      apiRoute: "/mcp",
      apiHandler: { fetch: (req, env, ctx) => handleMcp(req, env, ctx) },
      defaultHandler: {
        fetch: (req, env, ctx) => (new URL(req.url).pathname === "/authorize" ? authorize(req, env, ctx) : app(req, env, ctx)),
      },
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/oauth/token",
      clientRegistrationEndpoint: "/oauth/register",
      scopesSupported: [SCOPE],
      requiredScopes: [SCOPE],
      clientIdMetadataDocumentEnabled: true,
      accessTokenTTL: 3600,
      // Stays connected as long as it's used at least once every 90 days
      refreshTokenIdleTTL: 90 * DAY,
      resourceMetadata: { resource: `${origin}/mcp`, resource_name: "Seatdip", bearer_methods_supported: ["header"] },
    });
    providers.set(origin, p);
  }
  return p;
}

// ---------- the sign-in page ----------

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const PAGE_HEADERS = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "x-frame-options": "DENY",
};

function html(body, status = 200, extra) {
  const headers = new Headers(PAGE_HEADERS);
  for (const c of extra?.getSetCookie?.() ?? []) headers.append("set-cookie", c);
  extra?.forEach((v, k) => { if (k !== "set-cookie") headers.set(k, v); });
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Connect Seatdip</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;color:#eef3ff;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;
    background:#070b16 url(/bg.jpg) center/cover fixed}
  main{width:min(400px,calc(100vw - 32px));padding:28px 24px;border-radius:22px;background:rgba(14,20,36,.78);backdrop-filter:blur(24px);
    -webkit-backdrop-filter:blur(24px);border:1px solid rgba(255,255,255,.1);box-shadow:0 20px 60px rgba(0,0,0,.45)}
  .logo{font-weight:700;letter-spacing:-.02em;font-size:15px;color:#7cc4ff;margin-bottom:10px}
  h1{font-size:24px;line-height:1.2;margin:0 0 10px;letter-spacing:-.02em}
  p{color:#c3cde3;margin:0 0 12px}
  .quiet{color:#8e9ab5;font-size:14px}
  .warn{color:#ffb86b;font-size:14px}
  .error{background:rgba(255,90,90,.12);color:#ff9d9d;border-radius:12px;padding:10px 12px}
  label{display:block;color:#8e9ab5;font-size:14px;margin:16px 0 6px}
  input[type=email],input[type=text]{box-sizing:border-box;width:100%;padding:12px 14px;border-radius:12px;border:1px solid rgba(255,255,255,.12);
    background:rgba(255,255,255,.06);color:#eef3ff;font-size:16px}
  input.code{letter-spacing:.4em;font-size:22px;text-align:center}
  .row{display:flex;flex-direction:row-reverse;gap:10px;margin-top:18px}
  button{flex:1;padding:12px;border:0;border-radius:999px;font-size:16px;cursor:pointer}
  .go{background:#4da3ff;color:#06101f;font-weight:600}.no{background:rgba(255,255,255,.08);color:#c3cde3}
  b{color:#eef3ff}
</style></head><body><main><div class="logo">Seatdip</div>${body}</main></body></html>`, { status, headers });
}

const errorPage = (text, status = 400) =>
  html(`<h1>Can't connect</h1><p>${esc(text)}</p><p class="quiet">Start again from the app you were connecting.</p>`, status);

function redirect(location, headers) {
  const h = new Headers(headers);
  h.set("location", location);
  h.set("cache-control", "no-store");
  return new Response(null, { status: 302, headers: h });
}

// step "email" asks for the email; step "code" asks for the 6-digit code
async function consentPage(helpers, authReq, { step = "email", email = "", error = "", status = 200 } = {}) {
  const d = await helpers.describeConsent(authReq);
  const { handle, headers } = await helpers.beginConsent(authReq);
  const who = d.clientDomain
    ? `<b>${esc(d.clientName)}</b> <span class="quiet">(${esc(d.clientDomain)})</span>`
    : `<b>${esc(d.clientName)}</b> <span class="quiet">(name not verified)</span>`;
  const top = `<h1>Connect to Seatdip</h1>
    <p>${who} wants to see fares and read and change your routes, trips, alerts and settings.</p>
    <p class="quiet">It will send you back to <b>${esc(d.redirectHost)}</b>.</p>
    ${d.redirectIsLoopback ? `<p class="warn">That's an app on this computer. Only continue if you just started this yourself.</p>` : ""}
    ${error ? `<p class="error">${esc(error)}</p>` : ""}`;
  const form = step === "code"
    ? `<p>We emailed a 6-digit code to <b>${esc(email)}</b>. It works for 15 minutes.</p>
      <form method="post"><input type="hidden" name="handle" value="${esc(handle)}"><input type="hidden" name="email" value="${esc(email)}">
      <label for="c">Code</label><input id="c" class="code" type="text" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" autofocus>
      <div class="row"><button class="go" type="submit" name="action" value="approve">Connect</button><button class="no" type="submit" name="action" value="deny">Cancel</button></div>
      </form>
      <form method="post"><input type="hidden" name="handle" value="${esc(handle)}"><input type="hidden" name="email" value="${esc(email)}">
      <p class="quiet" style="margin-top:14px">No email? <button class="no" style="flex:none;padding:4px 12px;font-size:14px" name="action" value="send">Send a new code</button></p></form>`
    : `<form method="post"><input type="hidden" name="handle" value="${esc(handle)}">
      <label for="e">Your Seatdip email</label><input id="e" type="email" name="email" value="${esc(email)}" autocomplete="email" required autofocus>
      <div class="row"><button class="go" type="submit" name="action" value="send">Email me a code</button><button class="no" type="submit" name="action" value="deny" formnovalidate>Cancel</button></div>
      </form><p class="quiet" style="margin-top:14px">No account yet? Sign up free at <b>seatdip</b> first.</p>`;
  return html(top + form, status, headers);
}

async function authorize(req, env, ctx) {
  const helpers = env.OAUTH_PROVIDER;
  if (!helpers) return errorPage("Sign-in isn't set up.", 500);
  if (req.method !== "GET" && req.method !== "POST") return errorPage("Method not allowed.", 405);

  let authReq;
  try {
    authReq = await helpers.parseAuthRequest(req);
  } catch (err) {
    if (err instanceof AuthorizationError) return err.redirectTo ? redirect(err.redirectTo) : errorPage(err.description || "The request wasn't valid.");
    if (err instanceof CimdFetchError) return errorPage("Couldn't look up the app that's asking.", 502);
    throw err;
  }
  if (req.method === "GET") return consentPage(helpers, authReq);

  if (Number(req.headers.get("content-length") ?? 0) > 8192) return errorPage("That form was too big.", 413);
  let form;
  try { form = await req.formData(); } catch { return errorPage("That form wasn't readable."); }
  const handle = String(form.get("handle") ?? "");
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 120);
  const action = form.get("action");

  try {
    if (action === "deny") {
      const denied = await helpers.denyConsent(req, handle);
      return redirect(denied.redirectTo, denied.headers);
    }
    if (action === "send") {
      if (!email.includes("@")) return consentPage(helpers, authReq, { error: "Enter your email.", status: 400 });
      // Same answer whether or not the account exists
      await sendCode(env, ctx, email);
      return consentPage(helpers, authReq, { step: "code", email });
    }
    const user = await checkCode(env, email, form.get("code"));
    if (typeof user === "string") return consentPage(helpers, authReq, { step: "code", email, error: user, status: 401 });

    const approved = await helpers.approveConsent(req, handle, { scope: [SCOPE] });
    const { redirectTo } = await helpers.completeAuthorization({
      request: approved.request,
      userId: String(user.id),
      metadata: { label: "Claude connector", email: user.email, at: new Date().toISOString() },
      scope: [SCOPE],
      props: { userId: user.id },
    });
    return redirect(redirectTo, approved.headers);
  } catch (err) {
    // A stale or reused form (a handle works once, in the browser that opened it)
    if (err instanceof AuthorizationError) return consentPage(helpers, authReq, { email, error: "That page expired. Try again.", status: 400 });
    throw err;
  }
}
