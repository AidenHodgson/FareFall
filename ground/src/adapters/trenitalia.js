// Trenitalia, through the JSON API behind lefrecce.it (Trenitalia's own
// booking site). Covers Frecce and Intercity, and regional trains too. No key.

import {fetchJson, parseDuration} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'trenitalia';
export const label = 'Trenitalia';
export const covers = ['IT'];
const BASE = 'https://www.lefrecce.it/Channels.Website.BFF.WEB/website';
const BOOK_URL = 'https://www.trenitalia.com/en.html';
const HEADERS = {
	'Accept': 'application/json',
	'Content-Type': 'application/json',
	'Accept-Language': 'en-GB',
	'Origin': 'https://www.lefrecce.it',
	'Referer': 'https://www.lefrecce.it/',
};

async function findStation(query) {
	const url = `${BASE}/locations/search?name=${encodeURIComponent(query)}&limit=5`;
	const data = await fetchJson(url, {headers: HEADERS});
	const list = Array.isArray(data) ? data : (data?.locations ?? data?.stations ?? []);
	const hit = list[0];
	if (!hit) return null;
	return {id: hit.id ?? hit.locationId, name: hit.displayName ?? hit.name};
}

export function solutionToOffer(entry, checkedAt) {
	const s = entry?.solution ?? entry ?? {};
	const trains = (s.trains ?? [])
		.filter((t) => !t.urban && t.acronym !== 'UB')
		.map((t) => [t.acronym ?? t.description ?? t.denomination, t.name].filter(Boolean).join(' '))
		.filter(Boolean);
	return makeOffer({
		operator: name,
		price: s.price?.amount ?? null,
		currency: s.price?.currency ?? 'EUR',
		depart: s.departureTime ?? null,
		arrive: s.arrivalTime ?? null,
		durationMin: parseDuration(s.duration) ?? undefined,
		changes: trains.length ? trains.length - 1 : null,
		trains,
		// Only SALEABLE solutions can actually be bought. Others (INHIBITED)
		// usually price just one of the trains, so they never count as cheapest.
		partialFare: s.status != null && s.status !== 'SALEABLE',
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

export function solutionsBody(fromId, toId, date) {
	return {
		departureLocationId: fromId,
		arrivalLocationId: toId,
		departureTime: `${date}T06:00:00.000`,
		adults: 1,
		children: 0,
		criteria: {
			frecceOnly: false,
			regionalOnly: false,
			noChanges: false,
			order: 'DEPARTURE_DATE',
			limit: 10,
			offset: 0,
		},
		advancedSearchRequest: {bestFare: false},
	};
}

export async function priceLeg(leg, {date}) {
	const from = await findStation(leg.from.trenitalia ?? leg.from.name);
	const to = await findStation(leg.to.trenitalia ?? leg.to.name);
	if (!from || !to) {
		return {status: 'not_found', note: `no Trenitalia station for ${from ? leg.to.name : leg.from.name}`};
	}
	let data;
	try {
		data = await fetchJson(`${BASE}/ticket/solutions`, {
			method: 'POST',
			headers: HEADERS,
			body: JSON.stringify(solutionsBody(from.id, to.id, date)),
		});
	} catch (e) {
		// Trenitalia answers 400 when it simply has no trains for the pair.
		if (e.status === 400 && /no travel solutions/i.test(e.message)) {
			return {status: 'no_route', matched: {from: from.name, to: to.name}, offers: []};
		}
		throw e;
	}
	const checkedAt = new Date().toISOString();
	const solutions = data?.solutions ?? [];
	const offers = solutions.map((s) => solutionToOffer(s, checkedAt));
	const priced = offers.filter((o) => o.price != null);
	return {
		status: priced.length ? 'ok' : 'no_price',
		matched: {from: from.name, to: to.name},
		offers,
		// RAW=1 keeps two untouched solutions for checking what a price covers
		raw: process.env.RAW ? solutions.slice(0, 2) : undefined,
	};
}
