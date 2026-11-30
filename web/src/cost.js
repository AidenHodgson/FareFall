// True cost (bag fees) and the book-or-wait call.
import { airlineName, regionOf } from "./data.js";
import { money } from "./ui.js";

// First checked bag, each way, economy, flights within North America. From the airlines'
// published fees as of May 2026 (PIRG's survey). Prepaid price where there is one.
export const BAG_FEES_AS_OF = "May 2026";
const BAG = { DL: 45, AA: 45, UA: 45, AS: 45, WN: 45, B6: 49, HA: 45, F9: 69, G4: 50, AC: 45, WS: 45, AM: 45, Y4: 45, CM: 45, AV: 45 };
const CARRY_ON = { F9: 69, G4: 50 };  // budget airlines that charge for a carry-on
const NEAR = new Set(["us", "canada", "latam", "caribbean"]);
const LEGACY = new Set(["DL", "AA", "UA", "AS", "B6", "AC", "BA", "AF", "KL", "LH", "VS", "IB", "EI"]);

// { total, lines: [..], note } for a round trip with one checked bag
export function trueCost(f) {
  const near = NEAR.has(regionOf(f.destination)) && NEAR.has(regionOf(f.origin));
  const c = f.carrier?.[0];
  if (!near) {
    return { total: null, lines: [],
      note: "Standard economy on most full-service airlines includes one checked bag on trips like this. Basic economy often doesn't, and can add $60 to $150 each way for a bag." };
  }
  const bag = BAG[c] ?? 45;
  const carry = CARRY_ON[c] || 0;
  const lines = [`Checked bag ${money(bag)} each way${c ? ` on ${airlineName(c)}` : " (typical)"}`];
  if (carry) lines.push(`Carry-on ${money(carry)} each way`);
  return { total: f.price + 2 * (bag + carry), lines, note: `Bag fees as of ${BAG_FEES_AS_OF}. Check the airline before you pay.` };
}

export function basicEconomyNote(f) {
  const c = f.carrier?.[0];
  if (!c || !LEGACY.has(c)) return "";
  return `The lowest ${airlineName(c)} price is often basic economy: no seat choice, boards last, and usually no changes.`;
}

// Usual best time to book, by trip type. Rules of thumb, not a promise.
export function bookOrWait({ depart, destination, origin, sale, trend }) {
  const days = Math.round((new Date(depart + "T12:00:00Z") - Date.now()) / 86400000);
  const near = NEAR.has(regionOf(destination)) && NEAR.has(regionOf(origin));
  const [lo, hi] = near ? [21, 90] : [60, 240];
  const span = near ? "about 3 weeks to 3 months out" : "about 2 to 8 months out";
  const t = trend?.tone;
  if (sale || t === "good") return { tone: "good", call: "Book it", why: `${sale ? "It's on sale" : "It's cheaper than most of the last 60 days"}, and sale prices rarely last.` };
  if (days < lo) return { tone: "rising", call: "Book soon", why: `It leaves in ${days} days. Prices usually climb from here, so waiting rarely pays.` };
  if (days <= hi) {
    if (t === "wait") return { tone: "wait", call: "Watch for a few days", why: `Prices have been dropping, and you're in the usual best window (${span}).` };
    return { tone: t === "rising" ? "rising" : "neutral", call: t === "rising" ? "Book soon" : "Fine to book", why: `You're in the usual best window for this kind of trip (${span}).${t === "rising" ? " And prices are rising." : ""}` };
  }
  return { tone: "wait", call: "Wait and watch", why: `It's still early. Fares for trips like this are often lowest ${span}. Turn on alerts and FareFall will tell you if it goes on sale.` };
}
