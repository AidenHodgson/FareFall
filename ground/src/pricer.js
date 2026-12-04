// Asks each operator for a price on one leg, one operator at a time, and
// keeps going when one fails. Every result has the same shape, so the site
// can later show "Trenitalia €29.90, Italo €24.90, FlixBus €12.99" side by side.

import * as db from './adapters/db.js';
import * as trenitalia from './adapters/trenitalia.js';
import * as sbb from './adapters/sbb.js';
import * as oebb from './adapters/oebb.js';
import * as italo from './adapters/italo.js';
import * as renfe from './adapters/renfe.js';
import * as mav from './adapters/mav.js';
import * as regiojet from './adapters/regiojet.js';
import * as leoexpress from './adapters/leoexpress.js';
import * as europeansleeper from './adapters/europeansleeper.js';
import * as snalltaget from './adapters/snalltaget.js';
import * as flixbus from './adapters/flixbus.js';
import {bestOffer} from './offer.js';
import {describeError, sleep} from './util.js';

// National railways first, then private trains, then buses.
export const ADAPTERS = {db, trenitalia, italo, sbb, oebb, renfe, mav, regiojet, leoexpress, europeansleeper, snalltaget, flixbus};

// Only ask an operator about legs that start or end in a country it sells.
export function servesLeg(adapter, leg) {
	if (!adapter.covers) return true;
	const ends = [leg.from.country, leg.to.country].filter(Boolean);
	if (!ends.length) return true;
	return ends.some((c) => adapter.covers.includes(c));
}

export function pickAdapters(only) {
	const wanted = String(only ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
	if (!wanted.length) return Object.values(ADAPTERS);
	const unknown = wanted.filter((w) => !ADAPTERS[w]);
	if (unknown.length) throw new Error(`unknown operator: ${unknown.join(', ')}`);
	return wanted.map((w) => ADAPTERS[w]);
}

// An operator that times out twice in one run is skipped for the rest of it,
// rather than making every later leg wait for it.
const timeouts = new Map();
const MAX_TIMEOUTS = 2;

export async function priceLeg(leg, {date, adapters = Object.values(ADAPTERS), pauseMs = 1500} = {}) {
	const results = [];
	for (const adapter of adapters) {
		if (!servesLeg(adapter, leg)) continue;
		if ((timeouts.get(adapter.name) ?? 0) >= MAX_TIMEOUTS) {
			results.push({operator: adapter.name, label: adapter.label, ms: 0, offers: [], status: 'error', error: 'skipped, timed out twice already this run'});
			continue;
		}
		const started = Date.now();
		let r;
		try {
			r = await adapter.priceLeg(leg, {date});
		} catch (e) {
			r = {status: 'error', error: describeError(e)};
			if (r.error === 'timed out') timeouts.set(adapter.name, (timeouts.get(adapter.name) ?? 0) + 1);
		}
		results.push({operator: adapter.name, label: adapter.label, ms: Date.now() - started, offers: [], ...r});
		if (r.status !== 'needs_key') await sleep(pauseMs);
	}
	return {leg, date, results, best: bestOffer(results.flatMap((r) => r.offers ?? []))};
}
