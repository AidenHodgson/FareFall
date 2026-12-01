// SBB (Swiss trains), through OJP on opentransportdata.swiss, the official
// open data platform for Swiss public transport. Prices come from SBB's own
// NOVA fare system. Needs a free API key in OJP_FARE_API_KEY; without one this
// adapter just reports "needs key".
//
// Three calls per leg: find each stop, plan the trip, then ask the fare for
// that exact trip. Untested until a key exists, so expect to adjust it.

import {fetchText, HttpError} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'sbb';
export const label = 'SBB';
const BOOK_URL = 'https://www.sbb.ch/en';
const REQUESTOR = 'seatdip_prod';

const endpoint = () => process.env.OJP_FARE_URL || 'https://api.opentransportdata.swiss/ojp20';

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

async function ojp(body) {
	const r = await fetchText(endpoint(), {
		method: 'POST',
		headers: {
			'Content-Type': 'application/xml',
			'Authorization': `Bearer ${process.env.OJP_FARE_API_KEY}`,
		},
		body,
	});
	if (!r.ok) throw new HttpError(r.status, endpoint(), r.text.replace(/\s+/g, ' ').slice(0, 240));
	const err = tagText(r.text, 'ErrorText') ?? tagText(r.text, 'Description');
	if (err && !/<(?:\w+:)?(TripResult|PlaceResult|FareResult)/.test(r.text)) throw new Error(`OJP: ${err}`);
	return r.text;
}

async function findStop(query) {
	const xml = await ojp(envelope(`<OJPLocationInformationRequest>
        <siri:RequestTimestamp>{{now}}</siri:RequestTimestamp>
        <InitialInput><Name>${esc(query)}</Name></InitialInput>
        <Restrictions><Type>stop</Type><NumberOfResults>1</NumberOfResults></Restrictions>
      </OJPLocationInformationRequest>`));
	const ref = tagText(xml, 'StopPlaceRef');
	return ref ? {id: ref, name: tagText(xml, 'Text') ?? query} : null;
}

export async function priceLeg(leg, {date}) {
	if (!process.env.OJP_FARE_API_KEY) {
		return {status: 'needs_key', note: 'add a free opentransportdata.swiss key as the OJP_FARE_API_KEY secret'};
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
        <Params><NumberOfResults>1</NumberOfResults><UseRealtimeData>none</UseRealtimeData></Params>
      </OJPTripRequest>`));
	const trip = firstTripBlock(tripXml);
	if (!trip) return {status: 'no_price', note: 'SBB found no trip', matched: {from: from.name, to: to.name}, offers: []};

	const fareXml = await ojp(envelope(`<OJPFareRequest>
        <siri:RequestTimestamp>{{now}}</siri:RequestTimestamp>
        <TripFareRequest>${trip}</TripFareRequest>
        <Params><FareAuthorityFilter>ch:1:NOVA</FareAuthorityFilter><TravelClass>second</TravelClass></Params>
      </OJPFareRequest>`));
	const fares = parseFare(fareXml);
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
		note: 'full fare, no Half Fare card',
		offers,
	};
}
