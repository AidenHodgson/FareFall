// Snälltåget, the Swedish private train company (Stockholm to Malmö, and night
// trains to Copenhagen, Hamburg and Berlin), through the API its booking site
// uses. No key: the site hands out a guest token first. Prices are in SEK.

import {fetchJson, sleep, stationFor, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'snalltaget';
export const label = 'Snälltåget';
export const covers = ['SE', 'DK', 'DE'];
const TOKEN_URL = 'https://www.snalltaget.se/token/v2';
const SEARCH_URL = 'https://apiv2.snalltaget.se/orientation/searchjourney';
const BOOK_URL = 'https://www.snalltaget.se/en';

// Snälltåget's stop codes: a UIC number for Swedish stations, a plain name
// for the rest (that is what its own site sends).
export const STATIONS = {
	stockholm: '740000001', 'stockholm c': '740000001',
	norrkoping: '740000007', linkoping: '740000009', alvesta: '740000004',
	hassleholm: '740000006', lund: '740000120', are: '740000115', duved: '740000308',
	malmo: 'Malmö C', 'malmo c': 'Malmö C',
	copenhagen: 'Köpenhamn', kobenhavn: 'Köpenhamn', kopenhamn: 'Köpenhamn',
	hamburg: 'Hamburg', berlin: 'Berlin',
};

let token = null;

async function guestToken() {
	if (token) return token;
	const t = await fetchJson(TOKEN_URL, {headers: {'Accept': 'application/json'}});
	token = t?.access_token ?? null;
	if (!token) throw new Error('Snälltåget gave no guest token');
	return token;
}

export function routeToOffer(r, checkedAt) {
	const legs = r.legs ?? [];
	if (!legs.length) return null;
	const prices = r.bundleAvailability?.availability === false ? [] : (r.bundles ?? []).map((b) => b.price).filter((p) => p > 0);
	const modes = legs.map((l) => l.serviceType?.modality ?? '');
	return makeOffer({
		operator: name,
		price: prices.length ? Math.min(...prices) : null,
		currency: 'SEK',
		depart: legs[0].departureStation?.departureTimestamp ?? null,
		arrive: legs.at(-1).arrivalStation?.arrivalTimestamp ?? null,
		changes: legs.length - 1,
		trains: legs.map((l) => l.serviceType?.name || 'Snälltåget'),
		mode: modes.some((m) => /SLEEPER/i.test(m)) ? 'night train' : modes.every((m) => /BUS/i.test(m)) ? 'bus' : 'train',
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

async function search(leg, {date}) {
	const from = stationFor(leg.from, name, STATIONS);
	const to = stationFor(leg.to, name, STATIONS);
	if (!from || !to) return {status: 'not_found', note: `Snälltåget does not stop at ${from ? leg.to.city : leg.from.city}`};
	const bearer = await guestToken();
	await sleep(800);
	const data = await fetchJson(SEARCH_URL, {
		method: 'POST',
		headers: {'Accept': 'application/json', 'Content-Type': 'application/json', 'Authorization': `Bearer ${bearer}`},
		body: JSON.stringify({origin: from, destination: to, departure: date, oppositedate: null, passengers: [{type: 'AD'}], travelWithpet: false}),
	});
	const checkedAt = new Date().toISOString();
	const routes = (data?.offer?.travels ?? []).flatMap((t) => t.routes ?? []);
	const offers = routes.map((r) => routeToOffer(r, checkedAt)).filter(Boolean);
	return {
		status: offers.some((o) => o.price != null) ? 'ok' : offers.length ? 'no_price' : 'no_route',
		matched: {from, to},
		offers,
		raw: process.env.RAW ? routes.slice(0, 2) : undefined,
	};
}

export const priceLeg = stopOnRefusal(label, search);
