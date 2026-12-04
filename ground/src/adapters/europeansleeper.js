// European Sleeper, the Dutch-Belgian night train (Brussels and Amsterdam to
// Berlin and Prague), through the API behind its booking site. No key. It runs
// a few nights a week, so most dates have no train. Two steps: find the train,
// then ask what a seat or bed costs on it.

import {fetchJson, sleep, stationFor, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'europeansleeper';
export const label = 'European Sleeper';
export const covers = ['NL', 'BE', 'DE', 'CZ'];
const API = 'https://europeansleeperprod-api.azurewebsites.net/api/search';
const HEADERS = {'Accept': 'application/json', 'Content-Type': 'application/json', 'Origin': 'https://booking.europeansleeper.eu'};
const ADULT = 72;

// The booking system's own location ids, by city.
export const STATIONS = {
	brussels: '8800104', bruxelles: '8800104', antwerp: '8800210', antwerpen: '8800210',
	rotterdam: '8400530', amsterdam: '8400058', 'den haag': '8400280', 'the hague': '8400280',
	breda: '8400131', amersfoort: '8400055', deventer: '8400173', roosendaal: '8400526',
	berlin: '8010100', 'berlin hbf': '8010100', 'berlin ostbahnhof': '8010110',
	dresden: '8001305', 'bad schandau': '8001311',
	prague: '5457076', praha: '5457076', decin: '5455659', 'usti nad labem': '5453179',
};

// Cheapest bookable price on a train, by currency ({eur: 59} style maps).
export function lowestPrice(availability) {
	let low = null;
	for (const pc of availability?.availabilityResult?.availability?.priceClasses ?? []) {
		if (pc.bookable === false) continue;
		for (const ft of pc.fareTypes ?? []) {
			if (ft.bookable === false) continue;
			const eur = ft.prices?.eur ?? ft.prices?.EUR;
			if (eur > 0 && (low == null || eur < low)) low = eur;
		}
	}
	return low;
}

// Times can come as full timestamps or just "21:52"; a bare arrival time earlier
// than the departure is the next morning.
export function tripTimes(t, date) {
	const bare = (x) => /^\d{1,2}:\d{2}/.test(String(x ?? ''));
	const day = String(t.travelDate ?? date).slice(0, 10);
	let depart = t.departureTime ?? null;
	let arrive = t.arrivalTime ?? null;
	if (bare(depart)) depart = `${day}T${String(depart).padStart(5, '0').slice(0, 5)}:00`;
	if (bare(arrive)) {
		const hhmm = String(arrive).padStart(5, '0').slice(0, 5);
		const next = depart && hhmm < depart.slice(11, 16);
		const d = new Date(`${day}T12:00:00Z`);
		if (next) d.setUTCDate(d.getUTCDate() + 1);
		arrive = `${d.toISOString().slice(0, 10)}T${hhmm}:00`;
	}
	return {depart, arrive};
}

async function search(leg, {date}) {
	const from = stationFor(leg.from, name, STATIONS);
	const to = stationFor(leg.to, name, STATIONS);
	if (!from || !to) return {status: 'not_found', note: `European Sleeper does not stop at ${from ? leg.to.city : leg.from.city}`};
	const found = await fetchJson(`${API}/trains`, {
		method: 'POST', headers: HEADERS,
		body: JSON.stringify({fromLocationId: from, toLocationId: to, departureDate: `${date}T00:00:00.000Z`, returnDate: null, passengerTypes: [ADULT], bicycleCount: 0, petsCount: 0}),
	});
	const trips = (found?.routeSearchResults ?? [])
		.flatMap((x) => (x.searchResultOutward ?? []).map((d) => ({routeId: d.routeId, ...d.trip})))
		.filter((t) => t.trainNumber && String(t.travelDate ?? '').startsWith(date));
	if (!trips.length) return {status: 'no_route', matched: {from, to}, offers: [], note: 'no night train that date'};

	const checkedAt = new Date().toISOString();
	const offers = [];
	for (const t of trips.slice(0, 2)) {
		await sleep(1000);
		const avail = t.bookable === false ? null : await fetchJson(`${API}/availability`, {
			method: 'POST', headers: HEADERS,
			body: JSON.stringify({trainRouteId: t.routeId, fromLocationId: from, toLocationId: to, passengerTypes: [ADULT], trainNumber: t.trainNumber, travelDate: t.travelDate, bicycleCount: 0, connectingTrainSelection: null}),
		});
		offers.push(makeOffer({
			operator: name,
			price: avail ? lowestPrice(avail) : null,
			currency: 'EUR',
			...tripTimes(t, date),
			changes: 0,
			trains: [`European Sleeper ${t.trainNumber}`],
			mode: 'night train',
			bookUrl: `https://booking.europeansleeper.eu/en?departureStation=${from}&arrivalStation=${to}&departureDate=${date}`,
			checkedAt,
		}));
	}
	return {status: offers.some((o) => o.price != null) ? 'ok' : 'no_price', matched: {from, to}, offers};
}

export const priceLeg = stopOnRefusal(label, search);
