// JSON API for the FareFall phone app (and anyone who wants the data).
//   GET  /api/v1/deals?from=ATL&region=europe   best current fare per route
//   GET  /api/v1/route/ATL-LIS                   every date checked, trend, book-or-wait
//   GET  /api/v1/calendar?from=ATL&m=2027-03     cheapest fare leaving each day
//   POST /api/v1/auth/code    {email}            emails a 6-digit code
//   POST /api/v1/auth/verify  {email, code}      -> {token, name}; send it as "Authorization: Bearer <token>"
//   GET  /api/v1/me                              your routes, fares, trips and settings
//   POST /api/v1/devices      {token, platform}  register an Expo push token for alerts
//   POST /api/v1/devices/remove {token}
import { bestPerRoute, latestRows, sortFares } from "./board.js";
import { CITY, airlineName } from "./data.js";
import { bookOrWait, trueCost } from "./cost.js";
import { checkCode, sendCode } from "./auth.js";
import { loadUser } from "./account.js";

const json = (o, status = 200) => new Response(JSON.stringify(o), {
  status, headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" } });

function fareOut(f) {
  return { origin: f.origin, destination: f.destination, city: CITY[f.destination] || f.destination, from_city: CITY[f.origin] || f.origin,
    price: f.price, typical: f.typical, range: f.rangeLow ? [f.rangeLow, f.rangeHigh] : null, pct_off: f.pct, sale: f.sale,
    depart: f.depart, return: f.ret, airlines: f.carrier.map(airlineName), stops: f.stops, region: f.region,
    average: f.avg ?? null, dates_checked: f.checked ?? null, with_bag: trueCost(f).total };
}

async function bearer(request, env) {
  const m = (request.headers.get("authorization") || "").match(/^Bearer ([A-Za-z0-9_-]{10,})$/);
  if (!m) return null;
  return await env.DB.prepare("SELECT * FROM users WHERE token = ?").bind(m[1]).first();
}

export async function api(request, env, ctx, parts) {
  const method = request.method;
  if (method === "OPTIONS") return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST" } });
  const url = new URL(request.url);
  const p = parts.slice(2).join("/");
  const body = method === "POST" ? await request.json().catch(() => ({})) : {};

  if (p === "deals" && method === "GET") {
    const { rows, checkedAt } = await latestRows(env);
    const from = (url.searchParams.get("from") || "").toUpperCase();
    const region = url.searchParams.get("region");
    let fares = bestPerRoute(from ? rows.filter((r) => r.origin === from) : rows);
    if (region) fares = fares.filter((f) => f.region === region);
    return json({ checked_at: checkedAt, fares: sortFares(fares, url.searchParams.get("sort") === "price" ? "price" : "deal").map(fareOut) });
  }
  const rm = p.match(/^route\/([A-Z]{3})-([A-Z]{3})$/i);
  if (rm && method === "GET") {
    const [o, d] = [rm[1].toUpperCase(), rm[2].toUpperCase()];
    const { rows } = await latestRows(env);
    const mine = rows.filter((r) => r.origin === o && r.destination === d);
    const best = bestPerRoute(mine)[0];
    if (!best) return json({ error: "not checked yet" }, 404);
    const t = await env.DB.prepare("SELECT series FROM route_trends WHERE origin = ? AND destination = ? AND cabin = 'ECONOMY'").bind(o, d).first();
    return json({ best: fareOut(best), dates: mine.map((r) => ({ depart: r.depart_date, return: r.return_date, price: r.price })).sort((a, b) => a.depart.localeCompare(b.depart)),
      history: t ? JSON.parse(t.series || "[]") : [], advice: bookOrWait({ depart: best.depart, destination: d, origin: o, sale: best.sale }) });
  }
  if (p === "calendar" && method === "GET") {
    const from = (url.searchParams.get("from") || "ATL").toUpperCase();
    const m = /^\d{4}-\d{2}$/.test(url.searchParams.get("m") || "") ? url.searchParams.get("m") : new Date().toISOString().slice(0, 7);
    const { results } = await env.DB.prepare(
      `SELECT depart_date, MIN(price) AS price FROM prices WHERE origin = ? AND cabin = 'ECONOMY' AND checked_at >= datetime('now', '-3 days')
       AND substr(depart_date, 1, 7) = ? GROUP BY depart_date ORDER BY depart_date`).bind(from, m).all();
    return json({ from, month: m, days: results });
  }
  if (p === "auth/code" && method === "POST") {
    if (String(body.email || "").includes("@")) await sendCode(env, ctx, body.email);
    return json({ ok: true, note: "If that email has an account, a code is on its way." });
  }
  if (p === "auth/verify" && method === "POST") {
    const r = await checkCode(env, body.email, body.code);
    return typeof r === "string" ? json({ error: r }, 401) : json({ token: r.token, name: r.name });
  }

  const user = await bearer(request, env);
  if (!user) return json({ error: "sign in first" }, 401);
  if (p === "me" && method === "GET") {
    const { watches, fares } = await loadUser(env, user);
    const { results: trips } = await env.DB.prepare("SELECT * FROM bookings WHERE user_id = ? ORDER BY depart_date").bind(user.id).all();
    return json({ name: user.name, email: user.email, school: user.school, airlines: user.airlines, alerts_on: !!user.active,
      routes: watches.map((w) => ({ id: w.id, origin: w.origin, destination: w.destination, nights: [w.min_nights, w.max_nights], active: !!w.active })),
      fares: sortFares(fares, "deal").map(fareOut), trips });
  }
  if (p === "devices" && method === "POST") {
    const t = String(body.token || "");
    if (!/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(t)) return json({ error: "not an Expo push token" }, 400);
    await env.DB.prepare(`INSERT INTO devices (token, user_id, platform) VALUES (?, ?, ?)
      ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id, platform = excluded.platform`).bind(t, user.id, String(body.platform || "ios").slice(0, 10)).run();
    return json({ ok: true });
  }
  if (p === "devices/remove" && method === "POST") {
    await env.DB.prepare("DELETE FROM devices WHERE token = ? AND user_id = ?").bind(String(body.token || ""), user.id).run();
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
}
