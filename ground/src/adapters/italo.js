// Italo, Italy's private high-speed trains, through the API behind its own
// booking site. No key: the site hands out an anonymous session token, then a
// search runs in the background and we ask for the result a few times.

import {fetchText, fetchJson, HttpError, sleep, stationFor, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';
import {randomUUID} from 'node:crypto';

export const name = 'italo';
export const label = 'Italo';
export const covers = ['IT'];
const SITE = 'https://biglietti.italotreno.com';
const API = 'https://api-biglietti.italotreno.com/api/v1/booking';
const BOOK_URL = 'https://www.italotreno.com/en';

// Italo's own station codes, by city. A route file can set "italo" on a place
// to use a different station (for example "RTB" for Roma Tiburtina).
export const STATIONS = {
	milan: 'MC_', milano: 'MC_', 'milano centrale': 'MC_',
	rome: 'RMT', roma: 'RMT', 'roma termini': 'RMT',
	florence: 'SMN', firenze: 'SMN', 'firenze santa maria novella': 'SMN', 'firenze smn': 'SMN',
	naples: 'NAC', napoli: 'NAC', 'napoli centrale': 'NAC',
	venice: 'VSL', venezia: 'VSL', 'venezia santa lucia': 'VSL', 'venezia s lucia': 'VSL',
	bologna: 'BC_', 'bologna centrale': 'BC_',
	bolzano: 'BLZ', trento: 'TCN', verona: 'VPN', 'verona porta nuova': 'VPN',
	padua: 'PD_', padova: 'PD_', vicenza: 'VIC', brescia: 'BSC',
	turin: 'OUE', torino: 'OUE', 'torino porta susa': 'OUE', 'torino porta nuova': 'TOP',
	genoa: 'G__', genova: 'G__', salerno: 'SAL', bari: 'BAC', trieste: 'TSC',
	'reggio emilia': 'AAV',
};

async function login() {
	const r = await fetchText(`${SITE}/api/login`, {
		method: 'POST',
		headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'Origin': SITE},
		body: JSON.stringify({isAnonymous: true, workingId: randomUUID()}),
	});
	if (!r.ok) throw new HttpError(r.status, `${SITE}/api/login`, r.text.replace(/\s+/g, ' ').slice(0, 200));
	const cookies = r.headers.getSetCookie?.() ?? [];
	const found = cookies.map((c) => c.match(/^BIGSessionToken=([^;]+)/)?.[1]).find(Boolean);
	if (!found) throw new Error('Italo login gave no session token');
	return found;
}

export function searchBody(from, to, date) {
	return {
		isRoundTrip: false, departureStation: from, arrivalStation: to, departureDate: date,
		promoCode: '', passengersAges: null, seniorPassengers: 0, adultPassengers: 1,
		youngPassengers: 0, childPassengers: 0, culture: 'it-IT', referrerURL: '', promocodeAlias: '',
		hasPet: false, showBestPrices: true, showPrivateOffers: false, employeeOffer: null,
		portalType: 'B2C', isExclusive: false, flowType: 'Booking',
	};
}

// Cheapest adult fare on one train, preferring the discounted price.
export function segmentPrice(seg) {
	let low = null;
	for (const f of seg?.fares ?? []) {
		for (const p of f.paxFares ?? []) {
			if (p.paxType && p.paxType !== 'ADT') continue;
			const v = p.fullPaxDiscountPrice > 0 ? p.fullPaxDiscountPrice : p.fullPaxFarePrice;
			if (v > 0 && (low == null || v < low)) low = v;
		}
	}
	return low;
}

export function journeyToOffer(j, checkedAt) {
	const segs = j?.segments ?? [];
	if (!segs.length) return null;
	const prices = segs.map(segmentPrice);
	const missing = prices.some((p) => p == null);
	return makeOffer({
		operator: name,
		price: missing ? null : prices.reduce((a, b) => a + b, 0),
		currency: 'EUR',
		depart: segs[0].std ?? null,
		arrive: segs.at(-1).sta ?? null,
		changes: segs.length - 1,
		trains: segs.map((s) => `Italo ${s.trainNumber ?? ''}`.trim()),
		// A trip with a change is priced train by train here, which may not be a
		// fare Italo sells as one ticket, so it never counts as cheapest.
		partialFare: segs.length > 1 || (j.serviceProvider && j.serviceProvider.toUpperCase() !== 'ITALO'),
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

// Italo says how long to wait before asking for the result. The number is in
// milliseconds; anything odd falls back to 1.5 seconds, and we never wait more
// than 5 seconds between asks.
export function pollWait(pollAfter) {
	const ms = Number(pollAfter);
	if (!Number.isFinite(ms) || ms <= 0) return 1500;
	return Math.min(5000, Math.max(1000, ms < 50 ? ms * 1000 : ms));
}

async function search(leg, {date}) {
	const from = stationFor(leg.from, name, STATIONS);
	const to = stationFor(leg.to, name, STATIONS);
	if (!from || !to) return {status: 'not_found', note: `no Italo station for ${from ? leg.to.city : leg.from.city}`};
	if (from === to) return {status: 'no_route', offers: []};

	// Italo allows one search per session, so every search gets a fresh one.
	const bearer = await login();
	let op;
	try {
		op = await fetchJson(API, {
			method: 'POST',
			headers: {'Content-Type': 'application/json', 'Accept': 'application/json', 'Origin': SITE, 'Authorization': `Bearer ${bearer}`},
			body: JSON.stringify(searchBody(from, to, date)),
		});
	} catch (e) {
		// "stations are not loaded in planning": Italo does not run that pair.
		if (e.status === 404 && /invalidtriprequest|not loaded in planning/i.test(e.message)) {
			return {status: 'no_route', matched: {from, to}, offers: [], note: 'Italo does not run between these stations'};
		}
		throw e;
	}
	if (!op?.operationId) return {status: 'no_price', note: 'Italo started no search'};

	let status = null;
	for (let i = 0; i < 8; i++) {
		await sleep(pollWait(op.pollAfter));
		status = await fetchJson(`${API}/status/${op.operationId}`, {headers: {'Accept': 'application/json', 'Origin': SITE, 'Authorization': `Bearer ${bearer}`}});
		// Trips can come back before their trains are filled in; wait for those.
		if ((status?.trips ?? []).some((t) => t.travelSolutions?.length) || status?.isCompleted) break;
	}
	const checkedAt = new Date().toISOString();
	const journeys = (status?.trips ?? []).flatMap((t) => (t.travelSolutions ?? []).flatMap((s) => s.journeys ?? []));
	if (!journeys.length) return {status: 'no_route', matched: {from, to}, offers: []};
	const offers = journeys.map((j) => journeyToOffer(j, checkedAt)).filter(Boolean);
	return {
		status: offers.some((o) => o.price != null) ? 'ok' : 'no_price',
		matched: {from, to},
		offers,
		raw: process.env.RAW ? journeys.slice(0, 2) : undefined,
	};
}

export const priceLeg = stopOnRefusal(label, search);
