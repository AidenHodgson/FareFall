// Leo Express, the Czech private train and bus company (Prague, Ostrava,
// Kraków, Košice), through the GraphQL API its own site uses. No key.

import {fetchJson, isoInZone, placeKey, sleep, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'leoexpress';
export const label = 'Leo Express';
export const covers = ['CZ', 'SK', 'PL', 'UA'];
const API = 'https://graph.leoexpress.com/le';
const BOOK_URL = 'https://www.leoexpress.com/en';
const HEADERS = {'Accept': 'application/json', 'Content-Type': 'application/json', 'Origin': 'https://www.leoexpress.com'};

const SEARCH = `query ($from: String, $to: String, $date: String, $persons: [RateArgument], $currency: String, $locale: String, $platform: String) {
	searchResults(from: $from, to: $to, date: $date, persons: $persons, currency: $currency, locale: $locale, platform: $platform) {
		return_code return_msg
		connections { departure arrival traveltime allowed currency international
			transfers { __typename } lines { __typename } class_info { total } }
	}
}`;

let stations = null;

async function gql(query, variables) {
	const r = await fetchJson(API, {method: 'POST', headers: HEADERS, body: JSON.stringify({query, variables})});
	if (r?.errors?.length) throw new Error(`Leo Express: ${r.errors[0].message}`);
	return r?.data;
}

async function loadStations() {
	if (stations) return stations;
	const data = await gql('query { stations(locale: "en", platform: "website") { id name name_master country type } }');
	stations = new Map();
	for (const s of data?.stations ?? []) {
		for (const n of [s.name, s.name_master]) {
			const k = placeKey(n);
			if (k && !stations.has(k)) stations.set(k, s);
		}
	}
	return stations;
}

// The station for a place: the route file's "leoexpress" id, then an exact name
// match, then a station whose name starts with the city ("Praha hl.n." for Praha).
export function findStation(map, place) {
	if (place?.leoexpress) return {id: String(place.leoexpress), name: String(place.leoexpress)};
	for (const n of [place?.name, place?.city, place?.local]) {
		const hit = map.get(placeKey(n));
		if (hit) return hit;
	}
	for (const n of [place?.local, place?.city]) {
		const k = placeKey(n);
		if (!k) continue;
		for (const [key, s] of map) if (key.startsWith(`${k} `) && /hl|glown|main|central/i.test(s.name)) return s;
	}
	return null;
}

const toDate = (n) => (n == null ? null : new Date(n > 1e12 ? n : n * 1000));

export function connectionToOffer(c, checkedAt) {
	const totals = [c.class_info ?? []].flat().map((x) => Number(x?.total)).filter((x) => x > 0);
	const trains = (c.lines ?? []).length || 1;
	return makeOffer({
		operator: name,
		price: c.allowed === false || !totals.length ? null : Math.min(...totals),
		currency: c.currency ?? 'EUR',
		depart: isoInZone(toDate(c.departure), 'Europe/Prague'),
		arrive: isoInZone(toDate(c.arrival), 'Europe/Prague'),
		durationMin: c.traveltime ? Math.round(c.traveltime > 1440 ? c.traveltime / 60 : c.traveltime) : undefined,
		changes: Array.isArray(c.transfers) ? c.transfers.length : Math.max(0, trains - 1),
		trains: Array.from({length: trains}, () => 'Leo Express'),
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

async function search(leg, {date}) {
	const map = await loadStations();
	const from = findStation(map, leg.from);
	const to = findStation(map, leg.to);
	if (!from || !to) return {status: 'not_found', note: `Leo Express does not serve ${from ? leg.to.city : leg.from.city}`};
	await sleep(800);
	const data = await gql(SEARCH, {
		from: String(from.id), to: String(to.id), date: date.split('-').reverse().join('.'),
		persons: [{name: 'adult', cards: []}], currency: 'EUR', locale: 'en', platform: 'website',
	});
	const sr = data?.searchResults;
	const checkedAt = new Date().toISOString();
	const offers = (sr?.connections ?? []).map((c) => connectionToOffer(c, checkedAt)).filter((o) => String(o.depart ?? '').startsWith(date));
	return {
		status: offers.some((o) => o.price != null) ? 'ok' : offers.length ? 'no_price' : 'no_route',
		matched: {from: from.name, to: to.name},
		offers,
		note: offers.length ? undefined : sr?.return_msg || undefined,
		raw: process.env.RAW ? (sr?.connections ?? []).slice(0, 2) : undefined,
	};
}

export const priceLeg = stopOnRefusal(label, search);
