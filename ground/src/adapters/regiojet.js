// RegioJet, the Czech private train and bus company (yellow trains and buses
// across Central Europe), through the public API its own site uses. No key.
// Searches go city to city, so a city with several stations works too.

import {fetchJson, placeKey, sleep, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'regiojet';
export const label = 'RegioJet';
export const covers = ['CZ', 'SK', 'AT', 'HU', 'PL', 'DE', 'HR', 'SI', 'UA', 'RO', 'BE', 'NL', 'IT', 'RS', 'BG'];
const API = 'https://brn-ybus-pubapi.sa.cz/restapi';
const HEADERS = {'Accept': 'application/json', 'X-Lang': 'en', 'X-Currency': 'EUR'};

let cities = null;

async function loadCities() {
	if (cities) return cities;
	const data = await fetchJson(`${API}/consts/locations`, {headers: HEADERS});
	cities = new Map();
	for (const country of data ?? []) {
		for (const c of country.cities ?? []) {
			const entry = {id: c.id, name: c.name, country: country.code};
			for (const n of [c.name, ...(c.aliases ?? [])]) {
				const k = placeKey(n);
				if (k && !cities.has(k)) cities.set(k, entry);
			}
		}
	}
	return cities;
}

export function findCity(map, place) {
	if (place?.regiojet != null) return {id: place.regiojet, name: String(place.regiojet)};
	for (const n of [place?.city, place?.name]) {
		const hit = map.get(placeKey(n));
		if (hit) return hit;
	}
	return null;
}

export function routeToOffer(r, checkedAt, bookUrl) {
	const vehicles = r.vehicleTypes ?? [];
	const bus = vehicles.length > 0 && vehicles.every((v) => /bus/i.test(v));
	return makeOffer({
		operator: name,
		// Sold out or not bookable: keep the times, drop the price.
		price: r.bookable === false || r.freeSeatsCount === 0 ? null : r.priceFrom,
		currency: 'EUR',
		depart: r.departureTime ?? null,
		arrive: r.arrivalTime ?? null,
		changes: r.transfersCount ?? null,
		trains: vehicles.map((v) => (/bus/i.test(v) ? 'RegioJet bus' : 'RegioJet train')),
		mode: bus ? 'bus' : 'train',
		seatsLeft: r.freeSeatsCount ?? null,
		bookUrl,
		checkedAt,
	});
}

async function search(leg, {date}) {
	const map = await loadCities();
	const from = findCity(map, leg.from);
	const to = findCity(map, leg.to);
	if (!from || !to) return {status: 'not_found', note: `RegioJet does not serve ${from ? leg.to.city : leg.from.city}`};
	await sleep(800);
	const q = new URLSearchParams({
		fromLocationId: from.id, toLocationId: to.id, fromLocationType: 'CITY', toLocationType: 'CITY',
		departureDate: date, tariffs: 'REGULAR',
	});
	const data = await fetchJson(`${API}/routes/search/simple?${q}`, {headers: HEADERS});
	const checkedAt = new Date().toISOString();
	const bookUrl = `https://regiojet.com/?departureDate=${date}&fromLocationId=${from.id}&fromLocationType=CITY&toLocationId=${to.id}&toLocationType=CITY&tariffs=REGULAR`;
	// The search returns the next few days too; keep the asked-for day.
	const routes = (data?.routes ?? []).filter((r) => String(r.departureTime ?? '').startsWith(date));
	const offers = routes.map((r) => routeToOffer(r, checkedAt, bookUrl));
	return {
		status: offers.some((o) => o.price != null) ? 'ok' : offers.length ? 'no_price' : 'no_route',
		matched: {from: from.name, to: to.name},
		offers,
		raw: process.env.RAW ? routes.slice(0, 2) : undefined,
	};
}

export const priceLeg = stopOnRefusal(label, search);
