// The one shape every operator's results get turned into.

import {minutesBetween} from './util.js';

// Rough rates for ranking offers in different currencies against each other.
// Only used to pick "cheapest"; prices are always shown in their own currency.
const APPROX_EUR = {EUR: 1, CHF: 1.07, GBP: 1.18, CZK: 0.04, HUF: 0.0025, PLN: 0.23, SEK: 0.087, DKK: 0.134, NOK: 0.085, RON: 0.2, BGN: 0.51};

export function normCurrency(c) {
	if (!c) return null;
	const s = String(c).trim();
	if (s === '€') return 'EUR';
	if (s === 'Fr.' || s === 'SFr.') return 'CHF';
	if (s === '£') return 'GBP';
	return s.toUpperCase();
}

export function makeOffer(o) {
	const price = typeof o.price === 'number' && Number.isFinite(o.price) && o.price > 0
		? Math.round(o.price * 100) / 100
		: null;
	return {
		operator: o.operator,
		price,
		currency: price == null ? null : normCurrency(o.currency) ?? 'EUR',
		depart: o.depart ?? null,
		arrive: o.arrive ?? null,
		durationMin: o.durationMin ?? minutesBetween(o.depart, o.arrive),
		changes: o.changes ?? null,
		trains: o.trains ?? [],
		// true when the operator only priced part of the trip (DB does this
		// for journeys that leave its own network)
		partialFare: Boolean(o.partialFare),
		// 'train', 'bus' or 'night train'
		mode: o.mode ?? 'train',
		// true when the operator only told us the day's cheapest fare, not which
		// train it is (Renfe's price calendar)
		dayLow: Boolean(o.dayLow),
		seatsLeft: o.seatsLeft ?? null,
		bookUrl: o.bookUrl ?? null,
		checkedAt: o.checkedAt ?? new Date().toISOString(),
	};
}

export function approxEur(offer) {
	if (offer?.price == null) return null;
	const rate = APPROX_EUR[offer.currency];
	return rate == null ? null : offer.price * rate;
}

// Cheapest full-trip price. Partial fares never win, because they leave out
// part of the journey and would look cheaper than they are.
export function bestOffer(offers) {
	let best = null;
	for (const o of offers) {
		if (o.partialFare) continue;
		const eur = approxEur(o);
		if (eur == null) continue;
		if (!best || eur < approxEur(best)) best = o;
	}
	return best;
}
