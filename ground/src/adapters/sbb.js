// SBB (Swiss trains), through OJP on opentransportdata.swiss, the official
// open data platform for Swiss public transport. Prices come from SBB's own
// NOVA fare system. Needs a free API key in OJP_FARE_API_KEY; without one this
// adapter just reports "needs key".
//
// Three calls per leg: find each stop, plan the trip, then ask the fare for
// that exact trip. SBB gives out separate keys: OJP_API_KEY for stops and trips
// (OJP 2.0) and OJP_FARE_API_KEY for prices (OJP Fare). With only one set, it is
// used for both.

import {fetchText, HttpError} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'sbb';
export const label = 'SBB';
export const covers = ['CH', 'LI'];
const BOOK_URL = 'https://www.sbb.ch/en';
const REQUESTOR = 'seatdip_prod';

// Stops and trips come from OJP 2.0; prices from the separate OJP Fare service
// (a beta that the same key can be subscribed to in the API manager).
const TRIP_URL = 'https://api.opentransportdata.swiss/ojp20';
const fareUrl = () => process.env.OJP_FARE_URL || 'https://api.opentransportdata.swiss/ojpfare/';

function envelope(inner) {
	const now = new Date().toISOString();
	return `<?xml version="1.0" encoding="UTF-8"?>
<OJP xmlns="http://www.vdv.de/ojp" xmlns:ojp="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri" version="2.0">
  <OJPRequest>
    <siri:ServiceRequest>
      <siri:RequestTimestamp>${now}</siri:RequestTimestamp>
      <siri:RequestorRef>${REQUESTOR}</siri:RequestorRef>
      ${inner.replaceAll('{{now}}', now)}
    </siri:ServiceRequest>
  </OJPRequest>
</OJP>`;
}

const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({'<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;'}[c]));

// First text inside <Tag> or <prefix:Tag>.
export function tagText(xml, tag, from = 0) {
	const re = new RegExp(`<(?:\\w+:)?${tag}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${tag}>`, 'g');
	re.lastIndex = from;
	const m = re.exec(xml);
	return m ? m[1].trim() : null;
}

// The whole first <Trip>...</Trip> block (not TripResult or TripLeg).
export function firstTripBlock(xml) {
	const m = xml.match(/<((?:\w+:)?Trip)(?:\s[^>]*)?>[\s\S]*?<\/\1>/);
	return m ? m[0] : null;
}

const DAY_PASS = '2361'; // NOVA sometimes offers a day pass instead; left out

// NOVA answers with one or more tickets that together cover the trip (each for a part,
// FromLegIdRef to ToLegIdRef). The price is their sum in second class.
export function parseTripFare(xml) {
	const parts = new Set();
	let total = 0;
	let currency = 'CHF';
	let found = false;
	const results = [...xml.matchAll(/<(?:\w+:)?TripFareResult(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?TripFareResult>/g)].map((m) => m[1]);
	for (const res of results) {
		const part = `${tagText(res, 'FromLegIdRef')}-${tagText(res, 'ToLegIdRef')}`;
		for (const m of res.matchAll(/<(?:\w+:)?FareProduct(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?FareProduct>/g)) {
			const fp = m[1];
			if (tagText(fp, 'FareProductId') === DAY_PASS) continue;
			if ((tagText(fp, 'FareClass') ?? '').startsWith('first')) continue;
			const price = Number(tagText(fp, 'Price'));
			if (!Number.isFinite(price) || price <= 0 || parts.has(part)) continue;
			parts.add(part);
			total += price;
			currency = tagText(fp, 'Currency') ?? currency;
			found = true;
		}
	}
	return found ? {amount: Math.round(total * 100) / 100, currency, tickets: parts.size} : null;
}

// NOVA prices commercial stops, so each platform-level stop in the trip's timed legs is
// swapped for its parent station (as SBB's reference client does). The trip also gets the
// answer's namespace declarations, so it still means the same once copied into a request.
export function tripForFare(deliveryXml, tripXml) {
	const parent = new Map();
	for (const m of deliveryXml.matchAll(/<(?:\w+:)?StopPoint(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?StopPoint>/g)) {
		const ref = tagText(m[1], 'StopPointRef');
		const up = tagText(m[1], 'ParentRef');
		if (ref && up) parent.set(ref, up);
	}
	let trip = tripXml.replace(/<((?:\w+:)?TimedLeg)(\s[^>]*)?>[\s\S]*?<\/\1>/g, (leg) =>
		leg.replace(/(<(?:\w+:)?StopPointRef>)([^<]+)(<\/(?:\w+:)?StopPointRef>)/g, (all, open, ref, close) =>
			parent.has(ref.trim()) ? `${open}${parent.get(ref.trim())}${close}` : all));
	const root = deliveryXml.match(/<(?:\w+:)?OJP\s[^>]*>/);
	const decls = root ? [...root[0].matchAll(/\sxmlns(?::\w+)?="[^"]*"/g)].map((d) => d[0]).join('') : '';
	trip = trip.replace(/^<((?:\w+:)?Trip)(\s[^>]*)?>/, (open, tag, attrs = '') => {
		const missing = decls.split(/(?=\sxmlns)/).filter((d) => d && !attrs.includes(d.trim().split('=')[0])).join('');
		return `<${tag}${attrs}${missing}>`;
	});
	return trip;
}

export function parseFare(xml) {
	const prices = [];
	const re = /<(?:\w+:)?FareProduct(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?FareProduct>/g;
	let m;
	while ((m = re.exec(xml))) {
		const block = m[1];
		const amount = Number(tagText(block, 'Price') ?? tagText(block, 'Amount') ?? tagText(block, 'NetPrice'));
		if (Number.isFinite(amount) && amount > 0) {
			prices.push({amount, currency: tagText(block, 'Currency') ?? 'CHF', name: tagText(block, 'Text') ?? tagText(block, 'FareProductName')});
		}
	}
	if (!prices.length) {
		const amount = Number(tagText(xml, 'Price'));
		if (Number.isFinite(amount) && amount > 0) prices.push({amount, currency: tagText(xml, 'Currency') ?? 'CHF'});
	}
	return prices;
}

const tripKey = () => process.env.OJP_API_KEY || process.env.OJP_FARE_API_KEY;
const fareKey = () => process.env.OJP_FARE_API_KEY || process.env.OJP_API_KEY;

async function ojp(body, url = TRIP_URL, key = tripKey()) {
	const r = await fetchText(url, {
		method: 'POST',
		headers: {
			'Content-Type': 'application/xml',
			'Authorization': `Bearer ${key}`,
		},
		body,
	});
	if (!r.ok) {
		// OJP explains a refusal inside the XML; keep that part, not the envelope
		const why = [...r.text.matchAll(/<(?:\w+:)?(?:ErrorText|Description|Text)(?:\s[^>]*)?>([^<]{3,})</g)].map((m) => m[1].trim());
		throw new HttpError(r.status, url, (why.join(' | ') || r.text.replace(/\s+/g, ' ')).slice(0, 600));
	}
	const err = tagText(r.text, 'ErrorText') ?? tagText(r.text, 'Description');
	if (err && !/<(?:\w+:)?(TripResult|PlaceResult|FareResult)/.test(r.text)) throw new Error(`OJP: ${err}`);
	return r.text;
}

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Every stop in a location answer, in order, with its name and modes.
export function parseStops(xml) {
	const out = [];
	const re = /<(?:\w+:)?PlaceResult(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?PlaceResult>/g;
	let m;
	while ((m = re.exec(xml))) {
		const block = m[1];
		const id = tagText(block, 'StopPlaceRef');
		if (!id) continue;
		const nameBlock = block.match(/<(?:\w+:)?StopPlaceName>([\s\S]*?)<\/(?:\w+:)?StopPlaceName>/);
		const name = (nameBlock && tagText(nameBlock[1], 'Text')) ?? tagText(block, 'Text') ?? id;
		const modes = [...block.matchAll(/<(?:\w+:)?PtMode>([^<]+)</g)].map((x) => x[1].trim());
		out.push({id, name, modes});
	}
	return out;
}

// Fuzzy search returns odd things ("Roma Termini" gave a bus stop in Norway),
// so prefer stops whose name has every word of the query and that trains serve.
export function pickStop(stops, query) {
	const words = fold(query).split(/[^a-z0-9]+/).filter((w) => w.length > 1);
	let best = null;
	let bestScore = -Infinity;
	for (const [i, s] of stops.entries()) {
		const name = fold(s.name);
		let score = -i * 0.1;
		score += words.filter((w) => name.includes(w)).length * 2;
		if (words.length && words.every((w) => name.includes(w))) score += 3;
		if (s.modes.includes('rail')) score += 3;
		if (/\bbus\b|busbahnhof|bus station|autostazione/.test(name)) score -= 4;
		if (score > bestScore) { best = s; bestScore = score; }
	}
	return best;
}

async function findStop(query) {
	const xml = await ojp(envelope(`<OJPLocationInformationRequest>
        <siri:RequestTimestamp>{{now}}</siri:RequestTimestamp>
        <InitialInput><Name>${esc(query)}</Name></InitialInput>
        <Restrictions><Type>stop</Type><NumberOfResults>10</NumberOfResults></Restrictions>
      </OJPLocationInformationRequest>`));
	const stop = pickStop(parseStops(xml), query);
	return stop ? {id: stop.id, name: stop.name} : null;
}

export async function priceLeg(leg, {date}) {
	if (!tripKey()) {
		return {status: 'needs_key', note: 'add free opentransportdata.swiss keys as the OJP_API_KEY and OJP_FARE_API_KEY secrets'};
	}
	const from = await findStop(leg.from.sbb ?? leg.from.name);
	const to = await findStop(leg.to.sbb ?? leg.to.name);
	if (!from || !to) return {status: 'not_found', note: `no SBB stop for ${from ? leg.to.name : leg.from.name}`};

	const tripXml = await ojp(envelope(`<OJPTripRequest>
        <siri:RequestTimestamp>{{now}}</siri:RequestTimestamp>
        <Origin>
          <PlaceRef><StopPlaceRef>${esc(from.id)}</StopPlaceRef><Name><Text>${esc(from.name)}</Text></Name></PlaceRef>
          <DepArrTime>${date}T07:00:00</DepArrTime>
        </Origin>
        <Destination>
          <PlaceRef><StopPlaceRef>${esc(to.id)}</StopPlaceRef><Name><Text>${esc(to.name)}</Text></Name></PlaceRef>
        </Destination>
        <Params><NumberOfResults>1</NumberOfResults><IncludeIntermediateStops>true</IncludeIntermediateStops><UseRealtimeData>none</UseRealtimeData></Params>
      </OJPTripRequest>`));
	const trip = firstTripBlock(tripXml);
	const fareTrip = trip ? tripForFare(tripXml, trip) : null;
	if (!trip) return {status: 'no_price', note: 'SBB found no trip', matched: {from: from.name, to: to.name}, offers: []};

	let fareXml;
	try {
		// Params come first, and the service needs EntitlementProducts present (empty = full fare).
		fareXml = await ojp(envelope(`<OJPFareRequest>
        <siri:RequestTimestamp>{{now}}</siri:RequestTimestamp>
        <Params><FareAuthorityFilter>ch:1:NOVA</FareAuthorityFilter><PassengerCategory>Adult</PassengerCategory><FareClass>secondClass</FareClass><Traveller><Age>30</Age><EntitlementProducts/></Traveller></Params>
        <TripFareRequest>${fareTrip}</TripFareRequest>
      </OJPFareRequest>`), fareUrl(), fareKey());
	} catch (e) {
		if (e.status === 401 || e.status === 403) {
			return {status: 'needs_key', note: `the OJP_FARE_API_KEY key isn't subscribed to OJP Fare (HTTP ${e.status})`, matched: {from: from.name, to: to.name}, offers: []};
		}
		if (process.env.RAW) {
			return {status: 'error', error: e.message, matched: {from: from.name, to: to.name}, offers: [], raw: {fareTrip: fareTrip.slice(0, 4000)}};
		}
		throw e;
	}
	const total = parseTripFare(fareXml);
	const fares = total ? [total] : parseFare(fareXml);
	const checkedAt = new Date().toISOString();
	const depart = tagText(trip, 'StartTime') ?? tagText(trip, 'TimetabledTime');
	const arrive = tagText(trip, 'EndTime');
	const transfers = Number(tagText(trip, 'Transfers'));
	const offers = fares.slice(0, 1).map((f) => makeOffer({
		operator: name,
		price: f.amount,
		currency: f.currency,
		depart,
		arrive,
		changes: Number.isFinite(transfers) ? transfers : null,
		bookUrl: BOOK_URL,
		checkedAt,
	}));
	return {
		status: offers.length ? 'ok' : 'no_price',
		matched: {from: from.name, to: to.name},
		note: offers.length ? 'full fare, no Half Fare card' : 'SBB answered without a price',
		offers,
		// RAW=1 keeps the start of each answer for debugging
		raw: process.env.RAW ? {trip: trip.slice(0, 2500), fare: fareXml.slice(0, 4000)} : undefined,
	};
}
