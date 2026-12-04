// ÖBB (Austrian Federal Railways), through the JSON API behind its ticket
// shop (shop.oebbtickets.at). Austria plus many trips into Germany, Italy,
// Switzerland and Liechtenstein. No key: the shop hands out an anonymous
// session, the same one a visitor's browser gets.
//
// Calls per leg: one session per run, two station searches, then a "travel
// action" (the shop's id for a from/to pair), the timetable and its prices.

import {fetchText, HttpError, sleep} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'oebb';
export const label = 'ÖBB';
// Countries where ÖBB sells tickets worth asking about. A leg is tried when
// either end is in one of them.
export const covers = ['AT', 'DE', 'LI', 'IT'];
const BOOK_URL = 'https://shop.oebbtickets.at/en/ticket';

// The shop's current address first, then the older one other clients used.
// A 404 means "not here", so we try the next; anything that looks like a
// refusal stops ÖBB for the rest of the run.
const HOSTS = process.env.OEBB_HOST ? [process.env.OEBB_HOST] : ['https://shop.oebbtickets.at', 'https://tickets.oebb.at'];
const GAP_MS = 1200;

let session = null;
let blockedThisRun = false;
let lastRequest = 0;

const snippet = (t) => t.replace(/\s+/g, ' ').slice(0, 240);

export function isRefusal(status) {
	return status === 401 || status === 403 || status === 429 || status === 452;
}

async function call(path, {method = 'GET', body, query} = {}) {
	const wait = lastRequest + GAP_MS - Date.now();
	if (wait > 0) await sleep(wait);
	lastRequest = Date.now();
	const qs = query ? `?${query}` : '';
	const url = `${session.base}${path}${qs}`;
	const headers = {
		'Accept': 'application/json',
		'AccessToken': session.accessToken,
		'SessionId': session.sessionId,
	};
	if (session.channel) headers.Channel = session.channel;
	if (body) headers['Content-Type'] = 'application/json';
	const r = await fetchText(url, {method, headers, body: body ? JSON.stringify(body) : undefined});
	if (!r.ok) throw new HttpError(r.status, url, snippet(r.text));
	try {
		return JSON.parse(r.text);
	} catch {
		throw new HttpError(r.status, url, `not JSON: ${snippet(r.text)}`);
	}
}

async function startSession() {
	for (const base of HOSTS) {
		const url = `${base}/api/domain/v4/init`;
		const r = await fetchText(url, {headers: {Accept: 'application/json'}});
		if (r.status === 404) continue;
		if (!r.ok) throw new HttpError(r.status, url, snippet(r.text));
		const j = JSON.parse(r.text);
		const accessToken = j.accessToken ?? j.token?.accessToken;
		if (!accessToken) throw new Error(`ÖBB session answer had no token: ${snippet(r.text)}`);
		return {base, accessToken, sessionId: j.sessionId, channel: j.channel};
	}
	throw new Error('no ÖBB shop address answered');
}

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Best station for a name: every word of the query in it, not a bus stop.
export function pickStation(list, query) {
	const words = fold(query).split(/[^a-z0-9]+/).filter((w) => w.length > 1);
	let best = null;
	let bestScore = -Infinity;
	for (const [i, s] of list.entries()) {
		const n = fold(s.name);
		let score = -i * 0.1 + words.filter((w) => n.includes(w)).length * 2;
		if (words.length && words.every((w) => n.includes(w))) score += 3;
		if (/\bbus\b|busbahnhof|bushaltestelle/.test(n)) score -= 4;
		if (score > bestScore) { best = s; bestScore = score; }
	}
	return best;
}

async function findStation(query) {
	const list = await call('/api/hafas/v1/stations', {query: `name=${encodeURIComponent(query)}&count=8`});
	const arr = Array.isArray(list) ? list : (list?.stations ?? []);
	const s = pickStation(arr.filter((x) => x.number != null), query);
	return s ? {number: Number(s.number), name: s.name} : null;
}

const text = (v) => (v && typeof v === 'object' ? (v.en ?? v.de ?? Object.values(v)[0]) : v);

export function trainName(section) {
	const c = section?.category;
	if (!c) return null;
	const kind = text(c.shortName) ?? text(c.displayName) ?? c.name;
	if (!kind || /walk|fu(ss|ß)weg|transfer/i.test(String(kind))) return null;
	return [kind, c.number].filter(Boolean).join(' ');
}

export function connectionToOffer(conn, offer, checkedAt) {
	const sections = conn?.sections ?? [];
	const first = sections[0];
	const last = sections.at(-1);
	const trains = sections.map(trainName).filter(Boolean);
	const ok = offer && typeof offer.price === 'number' && !offer.offerError &&
		(offer.availabilityState == null || offer.availabilityState === 'available');
	return makeOffer({
		operator: name,
		price: ok ? offer.price : null,
		currency: 'EUR',
		depart: first?.from?.departure ?? conn?.from?.departure ?? null,
		arrive: last?.to?.arrival ?? conn?.to?.arrival ?? null,
		changes: trains.length ? trains.length - 1 : (conn?.switches ?? null),
		trains,
		// ÖBB sometimes can only sell part of a cross-border trip
		partialFare: Boolean(offer?.isPartOffer ?? offer?.partialOffer ?? conn?.isPartOffer),
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

function passenger() {
	return {
		type: 'ADULT',
		id: Math.floor(Date.now() / 1000),
		me: false,
		remembered: false,
		challengedFlags: {hasHandicappedPass: false, hasAssistanceDog: false, hasWheelchair: false, hasAttendant: false},
		relations: [],
		cards: [],
		birthdateChangeable: true,
		birthdateDeletable: true,
		nameChangeable: true,
		passengerDeletable: true,
		isSelected: true,
	};
}

export async function priceLeg(leg, {date}) {
	if (blockedThisRun) return {status: 'blocked', note: 'skipped, ÖBB already refused us this run'};
	try {
		return await priceLegUnsafe(leg, {date});
	} catch (e) {
		if (isRefusal(e.status)) {
			blockedThisRun = true;
			return {status: 'blocked', note: `ÖBB refused the request (HTTP ${e.status})`, error: e.message};
		}
		throw e;
	}
}

async function priceLegUnsafe(leg, {date}) {
	session ??= await startSession();
	const from = await findStation(leg.from.oebb ?? leg.from.name);
	const to = await findStation(leg.to.oebb ?? leg.to.name);
	if (!from || !to) return {status: 'not_found', note: `no ÖBB station for ${from ? leg.to.name : leg.from.name}`};

	const when = `${date}T05:00:00.000Z`; // 06:00 in Central Europe
	const actions = await call('/api/offer/v2/travelActions', {
		method: 'POST',
		body: {datetime: when, from, to},
	});
	const action = (actions?.travelActions ?? []).find((a) => a?.entrypoint?.id === 'timetable') ?? actions?.travelActions?.[0];
	if (!action?.id) return {status: 'no_route', matched: {from: from.name, to: to.name}, note: 'ÖBB offered no timetable for this pair', offers: []};

	const tt = await call('/api/hafas/v4/timetable', {
		method: 'POST',
		body: {
			travelActionId: action.id,
			datetimeDeparture: when,
			datetimeArrival: '',
			reverse: false,
			sortType: 'DEPARTURE',
			count: 6,
			from,
			to,
			filter: {regionaltrains: false, direct: false, changeTime: false, wheelchair: false, bikes: false, trains: false, motorail: false, droppedConnections: false},
			passengers: [passenger()],
			debugFilter: {noAggregationFilter: false, noEqclassFilter: false, noNrtpathFilter: false, noPaymentFilter: false, useTripartFilter: false, noVbxFilter: false, noCategoriesFilter: false},
			timeout: {},
		},
	});
	const connections = tt?.connections ?? [];
	if (!connections.length) return {status: 'no_route', matched: {from: from.name, to: to.name}, offers: []};

	const ids = connections.map((c) => `connectionIds[]=${encodeURIComponent(c.id)}`).join('&');
	const priced = await call('/api/offer/v1/prices', {query: `${ids}&sortType=DEPARTURE`});
	const offersById = new Map((priced?.offers ?? []).map((o) => [o.connectionId, o]));

	const checkedAt = new Date().toISOString();
	const offers = connections.map((c) => connectionToOffer(c, offersById.get(c.id), checkedAt));
	return {
		status: offers.some((o) => o.price != null) ? 'ok' : 'no_price',
		matched: {from: from.name, to: to.name},
		host: session.base,
		offers,
		raw: process.env.RAW ? {connection: connections[0], offer: (priced?.offers ?? [])[0]} : undefined,
	};
}
