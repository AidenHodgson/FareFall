// FlixBus and FlixTrain, through the public search API the Flix site uses. No
// key. Covers buses almost everywhere in Europe (and FlixTrain in Germany and
// Sweden), so it gets asked about every leg.

import {fetchJson, sleep, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'flixbus';
export const label = 'FlixBus';
const API = 'https://global.api.flixbus.com';
const HEADERS = {'Accept': 'application/json'};

const cityCache = new Map();

export function pickCity(items, place) {
	const list = (items ?? []).filter((c) => c?.id);
	const want = String(place?.country ?? '').toLowerCase();
	return list.find((c) => want && String(c.country ?? '').toLowerCase() === want) ?? list[0] ?? null;
}

async function findCity(place) {
	if (place?.flixbus) return {id: place.flixbus, name: place.city ?? place.name};
	const q = place.city ?? place.name;
	if (cityCache.has(q)) return cityCache.get(q);
	const items = await fetchJson(`${API}/search/autocomplete/cities?q=${encodeURIComponent(q)}&lang=en&flixbus_cities_only=false`, {headers: HEADERS});
	const hit = pickCity(items, place);
	const city = hit ? {id: hit.id, name: hit.name} : null;
	cityCache.set(q, city);
	return city;
}

export function resultToOffer(r, checkedAt, bookUrl) {
	const legs = r.legs ?? [];
	const modes = legs.map((l) => String(l.means_of_transport ?? '').toLowerCase()).filter(Boolean);
	const train = modes.length > 0 && modes.every((m) => m.includes('train'));
	const available = r.status == null || r.status === 'available';
	const seats = r.available?.seats ?? r.remaining?.seats ?? null;
	return makeOffer({
		operator: name,
		price: available ? r.price?.total : null,
		currency: 'EUR',
		depart: r.departure?.date ?? null,
		arrive: r.arrival?.date ?? null,
		durationMin: r.duration ? (r.duration.hours ?? 0) * 60 + (r.duration.minutes ?? 0) : undefined,
		changes: legs.length ? legs.length - 1 : null,
		trains: modes.map((m) => (m.includes('train') ? 'FlixTrain' : 'FlixBus')),
		mode: train ? 'train' : 'bus',
		seatsLeft: seats,
		bookUrl,
		checkedAt,
	});
}

async function search(leg, {date}) {
	const from = await findCity(leg.from);
	await sleep(600);
	const to = await findCity(leg.to);
	if (!from || !to) return {status: 'not_found', note: `FlixBus has no city called ${from ? leg.to.city : leg.from.city}`};
	await sleep(600);
	const d = date.split('-').reverse().join('.');
	const q = new URLSearchParams({
		from_city_id: from.id, to_city_id: to.id, departure_date: d,
		products: JSON.stringify({adult: 1}), currency: 'EUR', locale: 'en', search_by: 'cities', include_after_midnight_rides: '1',
	});
	const data = await fetchJson(`${API}/search/service/v4/search?${q}`, {headers: HEADERS});
	const checkedAt = new Date().toISOString();
	const bookUrl = `https://shop.flixbus.com/search?departureCity=${from.id}&arrivalCity=${to.id}&rideDate=${d}&adult=1`;
	const results = (data?.trips ?? []).flatMap((t) => Object.values(t.results ?? {}));
	const offers = results.map((r) => resultToOffer(r, checkedAt, bookUrl));
	return {
		status: offers.some((o) => o.price != null) ? 'ok' : offers.length ? 'no_price' : 'no_route',
		matched: {from: from.name, to: to.name},
		offers,
		raw: process.env.RAW ? results.slice(0, 2) : undefined,
	};
}

export const priceLeg = stopOnRefusal(label, search);
