// Outside data that turns on with an API key (hidden until then).
//   TRAVELPAYOUTS_TOKEN  hostel and hotel price estimates for the whole-trip cost
// Nothing here runs, and nothing shows on the site, until the key is set as a Worker secret.
// Award seats (points) need a separate data source; see the README "Waiting on keys" section.

export function staysEnabled(env) {
  return !!env.TRAVELPAYOUTS_TOKEN;
}

// Cheapest place to stay per night in a city for the given dates, or null.
// Uses Travelpayouts' hotel data API; cached a day per city and month.
export async function nightlyStay(env, ctx, cityCode, checkIn, checkOut) {
  if (!staysEnabled(env)) return null;
  const key = new Request(`https://farefall-cache/stay/${cityCode}/${checkIn.slice(0, 7)}`);
  try {
    const hit = await caches.default.match(key);
    if (hit) return await hit.json();
    const api = `https://engine.hotellook.com/api/v2/cache.json?location=${encodeURIComponent(cityCode)}&checkIn=${checkIn}&checkOut=${checkOut}&currency=usd&limit=10&token=${env.TRAVELPAYOUTS_TOKEN}`;
    const r = await fetch(api);
    if (!r.ok) return null;
    const list = await r.json();
    const nights = Math.max(1, Math.round((new Date(checkOut) - new Date(checkIn)) / 86400000));
    const prices = (Array.isArray(list) ? list : []).map((h) => h.priceFrom / nights).filter((x) => x > 0).sort((a, b) => a - b);
    const out = prices.length ? { cheapest: Math.round(prices[0]), typical: Math.round(prices[Math.floor(prices.length / 2)]) } : null;
    ctx?.waitUntil(caches.default.put(key, new Response(JSON.stringify(out), { headers: { "cache-control": "public, max-age=86400" } })));
    return out;
  } catch {
    return null;
  }
}
