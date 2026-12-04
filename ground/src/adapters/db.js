// Deutsche Bahn, through db-vendo-client (the same API DB's own app uses).
// Covers Germany plus most cross-border trains into Austria, Italy and
// Switzerland. No key needed. Kept to about one request every 1.5 seconds.

import {createClient} from 'db-vendo-client';
import {profile as dbnavProfile} from 'db-vendo-client/p/dbnav/index.js';
import {defaultProfile} from 'db-vendo-client/lib/default-profile.js';
import {USER_AGENT, sleep} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'db';
export const label = 'Deutsche Bahn';
export const covers = ['DE', 'AT'];
const BOOK_URL = 'https://int.bahn.de/en';

// At most one DB request every 1.5 seconds (their limit is 60 a minute).
const GAP_MS = 1500;
let lastRequest = 0;
function politely(profile) {
	const request = profile.request ?? defaultProfile.request;
	return {
		...profile,
		request: async (...args) => {
			const wait = lastRequest + GAP_MS - Date.now();
			if (wait > 0) await sleep(wait);
			lastRequest = Date.now();
			return request(...args);
		},
	};
}

let client = null;
function getClient() {
	client ??= createClient(politely(dbnavProfile), USER_AGENT);
	return client;
}

// DB answers HTTP 452 "OPS_BLOCKED" when it refuses our traffic outright.
// We treat that as DB saying no and stop there, rather than trying another
// DB endpoint to get around it.
export function isBlocked(e) {
	const status = e?.statusCode ?? e?.response?.status;
	return status === 452 || /OPS_BLOCKED/.test(String(e?.message ?? ''));
}

async function findStop(c, query) {
	const results = await c.locations(query, {results: 3, addresses: false, poi: false});
	const stop = results.find((r) => r.type === 'stop' || r.type === 'station') ?? results[0];
	return stop ? {id: stop.id, name: stop.name} : null;
}

export function journeyToOffer(j, checkedAt) {
	const legs = j.legs ?? [];
	const rides = legs.filter((l) => !l.walking && l.line);
	const first = legs[0];
	const last = legs.at(-1);
	return makeOffer({
		operator: name,
		price: j.price?.amount ?? null,
		currency: j.price?.currency ?? null,
		partialFare: j.price?.partialFare,
		depart: first?.departure ?? first?.plannedDeparture ?? null,
		arrive: last?.arrival ?? last?.plannedArrival ?? null,
		changes: rides.length ? rides.length - 1 : null,
		trains: rides.map((l) => l.line?.name).filter(Boolean),
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

// Once DB blocks us, we send it nothing else for the rest of the run.
let blockedThisRun = false;

export async function priceLeg(leg, {date}) {
	if (blockedThisRun) return {status: 'blocked', note: 'skipped, DB already refused us this run'};
	try {
		return await priceLegUnsafe(leg, {date});
	} catch (e) {
		if (isBlocked(e)) {
			blockedThisRun = true;
			return {status: 'blocked', note: 'DB refused the request (HTTP 452 OPS_BLOCKED)'};
		}
		throw e;
	}
}

async function priceLegUnsafe(leg, {date}) {
	const c = getClient();
	const from = await findStop(c, leg.from.db ?? leg.from.name);
	const to = await findStop(c, leg.to.db ?? leg.to.name);
	if (!from || !to) {
		return {status: 'not_found', note: `no DB stop for ${from ? leg.to.name : leg.from.name}`};
	}

	// 06:00 Central European time. "bestprice" asks for the cheapest fare in
	// each part of the day, which is what we want. If DB refuses that, fall
	// back to a normal timetable search.
	const departure = new Date(`${date}T05:00:00Z`);
	let res;
	let mode = 'bestprice';
	let fallbackReason = null;
	try {
		res = await c.journeys(from.id, to.id, {departure, bestprice: true});
	} catch (e) {
		fallbackReason = e.message?.slice(0, 160) ?? String(e);
		mode = 'timetable';
		res = await c.journeys(from.id, to.id, {departure, results: 8});
	}

	const checkedAt = new Date().toISOString();
	const offers = (res.journeys ?? []).map((j) => journeyToOffer(j, checkedAt));
	const priced = offers.filter((o) => o.price != null);
	return {
		status: priced.length ? 'ok' : 'no_price',
		matched: {from: from.name, to: to.name},
		mode,
		note: fallbackReason ? `bestprice failed (${fallbackReason}), used timetable search` : undefined,
		offers,
	};
}
