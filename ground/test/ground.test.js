import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addDays, parseDuration, minutesBetween} from '../src/util.js';
import {makeOffer, bestOffer, normCurrency} from '../src/offer.js';
import {journeyToOffer} from '../src/adapters/db.js';
import {solutionToOffer, solutionsBody} from '../src/adapters/trenitalia.js';
import {tagText, firstTripBlock, parseFare, parseStops, pickStop, parseTripFare, tripForFare} from '../src/adapters/sbb.js';
import {pickAdapters, priceLeg, servesLeg} from '../src/pricer.js';
import {pickStation, connectionToOffer, trainName, isRefusal} from '../src/adapters/oebb.js';
import {cell, buildMarkdown, money} from '../src/report.js';

const leg = {from: {city: 'Milan', name: 'Milano Centrale'}, to: {city: 'Rome', name: 'Roma Termini'}};

test('dates and durations', () => {
	assert.equal(addDays('2027-01-30', 3), '2027-02-02');
	assert.equal(parseDuration('2h 15min'), 135);
	assert.equal(parseDuration('45min'), 45);
	assert.equal(parseDuration('3h'), 180);
	assert.equal(parseDuration('02:05'), 125);
	assert.equal(parseDuration('nonsense'), null);
	assert.equal(minutesBetween('2027-01-12T06:00:00+01:00', '2027-01-12T09:30:00+01:00'), 210);
});

test('offers drop bad prices and normalise currency', () => {
	assert.equal(makeOffer({operator: 'x', price: 0}).price, null);
	assert.equal(makeOffer({operator: 'x', price: 29.899999, currency: '€'}).price, 29.9);
	assert.equal(makeOffer({operator: 'x', price: 29.9, currency: '€'}).currency, 'EUR');
	assert.equal(normCurrency('Fr.'), 'CHF');
});

test('best offer skips partial fares and compares across currencies', () => {
	const offers = [
		makeOffer({operator: 'db', price: 9.9, currency: 'EUR', partialFare: true}),
		makeOffer({operator: 'sbb', price: 40, currency: 'CHF'}),
		makeOffer({operator: 'trenitalia', price: 41, currency: 'EUR'}),
	];
	assert.equal(bestOffer(offers).operator, 'trenitalia');
	assert.equal(bestOffer([]), null);
});

test('DB journey becomes an offer', () => {
	const j = {
		legs: [
			{departure: '2027-01-12T07:10:00+01:00', line: {name: 'EC 82'}},
			{walking: true},
			{arrival: '2027-01-12T11:02:00+01:00', line: {name: 'RB 6'}},
		],
		price: {amount: 39.9, currency: 'EUR', partialFare: false},
	};
	const o = journeyToOffer(j, 'now');
	assert.equal(o.price, 39.9);
	assert.equal(o.changes, 1);
	assert.deepEqual(o.trains, ['EC 82', 'RB 6']);
	assert.equal(o.durationMin, 232);
	assert.equal(journeyToOffer({legs: [], price: undefined}, 'now').price, null);
});

test('Trenitalia solution becomes an offer', () => {
	const s = {solution: {
		departureTime: '2027-01-12T06:05:00.000+01:00',
		arrivalTime: '2027-01-12T09:15:00.000+01:00',
		duration: '3h 10min',
		price: {currency: '€', amount: 29.9},
		trains: [{acronym: 'FR', name: '9515'}],
	}};
	const o = solutionToOffer(s, 'now');
	assert.equal(o.price, 29.9);
	assert.equal(o.currency, 'EUR');
	assert.equal(o.durationMin, 190);
	assert.equal(o.changes, 0);
	assert.deepEqual(o.trains, ['FR 9515']);
	assert.equal(solutionsBody(1, 2, '2027-01-12').departureTime, '2027-01-12T06:00:00.000');
	assert.equal(o.partialFare, false);
});

test('Trenitalia options that cannot be bought never win', () => {
	const sold = solutionToOffer({solution: {status: 'SALEABLE', price: {currency: '€', amount: 34.9}, trains: [{acronym: 'UB', urban: true}, {acronym: 'FR', name: '9611'}]}}, 'now');
	const blocked = solutionToOffer({solution: {status: 'INHIBITED', price: {currency: '€', amount: 5.4}}}, 'now');
	assert.deepEqual(sold.trains, ['FR 9611']);
	assert.equal(blocked.partialFare, true);
	assert.equal(bestOffer([blocked, sold]).price, 34.9);
});

test('SBB XML helpers', () => {
	const trip = '<ojp:TripResult><ojp:Trip><ojp:StartTime>2027-01-12T07:05:00Z</ojp:StartTime><ojp:TripLeg/></ojp:Trip></ojp:TripResult>';
	assert.match(firstTripBlock(trip), /^<ojp:Trip>/);
	assert.equal(tagText(trip, 'StartTime'), '2027-01-12T07:05:00Z');
	const fare = '<FareResult><FareProduct><FareProductName><Text>Single</Text></FareProductName><Price>51.00</Price><Currency>CHF</Currency></FareProduct></FareResult>';
	assert.deepEqual(parseFare(fare)[0], {amount: 51, currency: 'CHF', name: 'Single'});
});

test('SBB picks the train station, not a namesake bus stop', () => {
	const xml = `<PlaceResult><Place><StopPlace><StopPlaceRef>NO1</StopPlaceRef><StopPlaceName><Text>Lyngdal (Rom terminal) - Bus Station</Text></StopPlaceName></StopPlace><Mode><PtMode>bus</PtMode></Mode></Place></PlaceResult>
<PlaceResult><Place><StopPlace><StopPlaceRef>8300263</StopPlaceRef><StopPlaceName><Text>Roma Termini</Text></StopPlaceName></StopPlace><Mode><PtMode>rail</PtMode></Mode></Place></PlaceResult>`;
	const stops = parseStops(xml);
	assert.equal(stops.length, 2);
	assert.equal(pickStop(stops, 'Roma Termini').id, '8300263');
	const bz = [{id: 'b', name: 'Bolzano South (Stazione FS) - Bus Station', modes: ['bus']}, {id: 't', name: 'Bolzano/Bozen', modes: ['rail']}];
	assert.equal(pickStop(bz, 'Bolzano').id, 't');
});

test('SBB says needs key without one', async () => {
	delete process.env.OJP_FARE_API_KEY;
	delete process.env.OJP_API_KEY;
	const [sbb] = pickAdapters('sbb');
	const r = await sbb.priceLeg(leg, {date: '2027-01-12'});
	assert.equal(r.status, 'needs_key');
});

test('pricer keeps going when an adapter throws', async () => {
	const boom = {name: 'boom', label: 'Boom', priceLeg: async () => { throw new Error('nope'); }};
	const fine = {name: 'fine', label: 'Fine', priceLeg: async () => ({status: 'ok', offers: [makeOffer({operator: 'fine', price: 12, currency: 'EUR'})]})};
	const r = await priceLeg(leg, {date: '2027-01-12', adapters: [boom, fine], pauseMs: 0});
	assert.equal(r.results[0].status, 'error');
	assert.equal(r.results[0].error, 'nope');
	assert.equal(r.best.operator, 'fine');
	assert.throws(() => pickAdapters('db,nope'), /unknown operator/);
});

test('report cells and markdown', () => {
	const ok = {status: 'ok', offers: [
		makeOffer({operator: 'db', price: 50, currency: 'EUR'}),
		makeOffer({operator: 'db', price: 20, currency: 'EUR', partialFare: true}),
		makeOffer({operator: 'db', price: 45, currency: 'EUR'}),
	]};
	assert.equal(cell(ok), '€45.00 (3)');
	assert.equal(cell({status: 'needs_key'}), 'needs key');
	assert.equal(money(51, 'CHF'), 'CHF 51.00');
	const md = buildMarkdown({
		title: 'Test', startDate: '2027-01-12', checkedAt: '2026-12-01T10:00:00Z',
		operators: [{name: 'db', label: 'Deutsche Bahn'}],
		legs: [{leg, date: '2027-01-12', results: [{operator: 'db', label: 'Deutsche Bahn', ms: 900, ...ok}], best: ok.offers[2]}],
	});
	assert.match(md, /\| Milan → Rome \| 12 Jan \| €45\.00 \(3\) \| €45\.00 Deutsche Bahn \|/);
	assert.match(md, /Deutsche Bahn 1\/1/);
});

test('ÖBB pieces', () => {
	const list = [{number: 1, name: 'Innsbruck Hbf Busbahnhof'}, {number: 8101187, name: 'Innsbruck Hbf'}, {number: 3, name: 'Innsbruck Messe'}];
	assert.equal(pickStation(list, 'Innsbruck Hbf').number, 8101187);
	assert.equal(trainName({category: {shortName: {de: 'RJX', en: 'RJX'}, number: '163'}}), 'RJX 163');
	assert.equal(trainName({category: {name: 'Walk'}}), null);
	const conn = {id: 'c1', sections: [
		{from: {departure: '2027-01-14T07:28:00.000'}, to: {arrival: '2027-01-14T08:30:00.000'}, category: {shortName: 'REX', number: '5404'}},
		{from: {departure: '2027-01-14T08:40:00.000'}, to: {arrival: '2027-01-14T09:15:00.000'}, category: {shortName: 'RB', number: '5425'}},
	]};
	const o = connectionToOffer(conn, {connectionId: 'c1', price: 19.9, availabilityState: 'available'}, 'now');
	assert.equal(o.price, 19.9);
	assert.equal(o.changes, 1);
	assert.equal(o.durationMin, 107);
	assert.equal(connectionToOffer(conn, {price: 19.9, availabilityState: 'soldOut'}, 'now').price, null);
	assert.equal(connectionToOffer(conn, undefined, 'now').price, null);
	assert.equal(isRefusal(403), true);
	assert.equal(isRefusal(404), false);
});

test('operators are only asked about legs in countries they sell', () => {
	const [trenitalia, sbb, oebb] = pickAdapters('trenitalia,sbb,oebb');
	const milanBolzano = {from: {country: 'IT'}, to: {country: 'IT'}};
	const vaduzLucerne = {from: {country: 'LI'}, to: {country: 'CH'}};
	assert.equal(servesLeg(trenitalia, milanBolzano), true);
	assert.equal(servesLeg(sbb, milanBolzano), false);
	assert.equal(servesLeg(sbb, vaduzLucerne), true);
	assert.equal(servesLeg(oebb, vaduzLucerne), true);
	assert.equal(servesLeg(sbb, {from: {}, to: {}}), true);
});

test('SBB fare answer adds up the tickets for each part, second class only', () => {
	const xml = `<OJP><TripFareResult><FromLegIdRef>1</FromLegIdRef><ToLegIdRef>2</ToLegIdRef>
		<FareProduct><FareProductId>1</FareProductId><Price>44.00</Price><Currency>CHF</Currency><FareClass>secondClass</FareClass></FareProduct>
		<FareProduct><FareProductId>2</FareProductId><Price>78.00</Price><Currency>CHF</Currency><FareClass>firstClass</FareClass></FareProduct>
		<FareProduct><FareProductId>2361</FareProductId><Price>30.00</Price><Currency>CHF</Currency><FareClass>secondClass</FareClass></FareProduct>
	</TripFareResult><TripFareResult><FromLegIdRef>3</FromLegIdRef><ToLegIdRef>3</ToLegIdRef>
		<FareProduct><FareProductId>7</FareProductId><Price>3.50</Price><Currency>CHF</Currency><FareClass>secondClass</FareClass></FareProduct>
	</TripFareResult></OJP>`;
	assert.deepEqual(parseTripFare(xml), {amount: 47.5, currency: 'CHF', tickets: 2});
	assert.equal(parseTripFare('<OJP/>'), null);
});

test('SBB trip sent for a fare uses parent stations and keeps its namespaces', () => {
	const delivery = `<OJP xmlns="http://www.vdv.de/ojp" xmlns:siri="http://www.siri.org.uk/siri" version="2.0"><Places>
		<StopPoint><siri:StopPointRef>ch:1:sloid:5000:1</siri:StopPointRef><ParentRef>ch:1:sloid:5000</ParentRef></StopPoint></Places>
		<TripResult><Trip><TimedLeg><LegBoard><siri:StopPointRef>ch:1:sloid:5000:1</siri:StopPointRef></LegBoard></TimedLeg>
		<TransferLeg><LegStart><siri:StopPointRef>ch:1:sloid:5000:1</siri:StopPointRef></LegStart></TransferLeg></Trip></TripResult></OJP>`;
	const out = tripForFare(delivery, firstTripBlock(delivery));
	assert.match(out, /^<Trip xmlns="http:\/\/www.vdv.de\/ojp" xmlns:siri="http:\/\/www.siri.org.uk\/siri">/);
	assert.match(out, /<LegBoard><siri:StopPointRef>ch:1:sloid:5000<\/siri:StopPointRef>/);
	assert.match(out, /<LegStart><siri:StopPointRef>ch:1:sloid:5000:1<\/siri:StopPointRef>/);
});

// ---------------------------------------------------------------------------
// Operators added Dec 4 (shapes from each operator's own site's API)
// ---------------------------------------------------------------------------

import {placeKey, stationFor, looksBlocked, stopOnRefusal, isoInZone} from '../src/util.js';
import * as italo from '../src/adapters/italo.js';
import * as renfe from '../src/adapters/renfe.js';
import * as regiojet from '../src/adapters/regiojet.js';
import * as flixbus from '../src/adapters/flixbus.js';
import * as mav from '../src/adapters/mav.js';
import * as leo from '../src/adapters/leoexpress.js';
import * as snalltaget from '../src/adapters/snalltaget.js';
import * as sleeper from '../src/adapters/europeansleeper.js';
import {ADAPTERS} from '../src/pricer.js';

test('station tables match by city, station name or a per-operator value', () => {
	assert.equal(placeKey('Kraków Główny'), 'krakow glowny');
	assert.equal(stationFor({city: 'Rome', name: 'Roma Termini'}, 'italo', italo.STATIONS), 'RMT');
	assert.equal(stationFor({city: 'Rome', italo: 'RTB'}, 'italo', italo.STATIONS), 'RTB');
	assert.equal(stationFor({city: 'Sevilla'}, 'renfe', renfe.STATIONS), '51300');
	assert.equal(stationFor({city: 'Atlantis'}, 'renfe', renfe.STATIONS), null);
	assert.equal(stationFor({city: 'Malmö'}, 'snalltaget', snalltaget.STATIONS), 'Malmö C');
});

test('refusals stop an operator for the rest of the run', async () => {
	assert.equal(looksBlocked({status: 403}), true);
	assert.equal(looksBlocked({status: 500, message: 'HTTP 500'}), false);
	assert.equal(looksBlocked({status: 200, message: 'not JSON: <html>Just a moment...'}), true);
	let calls = 0;
	const guarded = stopOnRefusal('Test', async () => {
		calls++;
		throw Object.assign(new Error('HTTP 429 from x'), {status: 429});
	});
	assert.equal((await guarded({}, {})).status, 'blocked');
	assert.equal((await guarded({}, {})).note, 'skipped, Test already refused us this run');
	assert.equal(calls, 1);
	const bug = stopOnRefusal('Test', async () => { throw new Error('boom'); });
	await assert.rejects(() => bug({}, {}), /boom/);
});

test('every operator has a name, label and price function', () => {
	for (const [key, a] of Object.entries(ADAPTERS)) {
		assert.equal(a.name, key);
		assert.equal(typeof a.label, 'string');
		assert.equal(typeof a.priceLeg, 'function');
	}
});

test('Italo: direct trains count, trips with a change never win', () => {
	const seg = (n, std, sta, prices) => ({trainNumber: n, std, sta, fares: [{paxFares: prices.map(([full, disc]) => ({paxType: 'ADT', fullPaxFarePrice: full, fullPaxDiscountPrice: disc}))}]});
	assert.equal(italo.segmentPrice(seg('9901', '', '', [[59.9, 0], [79.9, 29.9]])), 29.9);
	const direct = italo.journeyToOffer({serviceProvider: 'ITALO', segments: [seg('9901', '2027-01-12T06:00:00', '2027-01-12T09:10:00', [[39.9, 0]])]});
	assert.equal(direct.price, 39.9);
	assert.equal(direct.durationMin, 190);
	assert.equal(direct.partialFare, false);
	const change = italo.journeyToOffer({serviceProvider: 'ITALO', segments: [seg('1', 'a', 'b', [[20, 0]]), seg('2', 'c', 'd', [[15, 0]])]});
	assert.equal(change.price, 35);
	assert.equal(change.partialFare, true);
	assert.equal(italo.searchBody('MC_', 'RMT', '2027-01-12').departureStation, 'MC_');
	assert.equal(italo.pollWait(1500), 1500);
	assert.equal(italo.pollWait(2), 2000);
	assert.equal(italo.pollWait(1500000), 5000);
	assert.equal(italo.pollWait(undefined), 1500);
});

test('Renfe: the price calendar gives a day-low price only when on sale', () => {
	const o = renfe.calendarToOffer({date: '2026-12-18', minPriceAvailable: true, minPrice: 37});
	assert.equal(o.price, 37);
	assert.equal(o.dayLow, true);
	assert.equal(o.depart, null);
	assert.equal(renfe.calendarToOffer({date: '2027-03-01', minPriceAvailable: false, minPrice: 0}), null);
});

test('RegioJet: cities by name or alias, sold-out trains keep times but no price', () => {
	const map = new Map([['praha', {id: 10202003, name: 'Prague'}], ['prague', {id: 10202003, name: 'Prague'}]]);
	assert.equal(regiojet.findCity(map, {city: 'Prague'}).id, 10202003);
	assert.equal(regiojet.findCity(map, {city: 'Ostrava'}), null);
	const r = {departureTime: '2027-01-12T06:20:00.000+01:00', arrivalTime: '2027-01-12T10:30:00.000+01:00', priceFrom: 14.9, transfersCount: 0, freeSeatsCount: 120, vehicleTypes: ['TRAIN']};
	const o = regiojet.routeToOffer(r, 'now', 'url');
	assert.equal(o.price, 14.9);
	assert.equal(o.durationMin, 250);
	assert.equal(o.mode, 'train');
	assert.equal(regiojet.routeToOffer({...r, freeSeatsCount: 0}, 'now', 'url').price, null);
	assert.equal(regiojet.routeToOffer({...r, vehicleTypes: ['BUS']}, 'now', 'url').mode, 'bus');
});

test('FlixBus: picks the city in the right country and reads ride results', () => {
	const items = [{id: 'a', name: 'Paris', country: 'US'}, {id: 'b', name: 'Paris', country: 'FR'}];
	assert.equal(flixbus.pickCity(items, {city: 'Paris', country: 'FR'}).id, 'b');
	assert.equal(flixbus.pickCity(items, {city: 'Paris'}).id, 'a');
	const r = {status: 'available', departure: {date: '2027-01-12T07:00:00.000+01:00'}, arrival: {date: '2027-01-12T11:35:00.000+01:00'}, duration: {hours: 4, minutes: 35}, price: {total: 19.99}, available: {seats: 7}, legs: [{means_of_transport: 'bus'}]};
	const o = flixbus.resultToOffer(r, 'now', 'url');
	assert.equal(o.price, 19.99);
	assert.equal(o.durationMin, 275);
	assert.equal(o.mode, 'bus');
	assert.equal(o.seatsLeft, 7);
	assert.equal(flixbus.resultToOffer({...r, status: 'full'}, 'now', 'url').price, null);
	assert.equal(flixbus.resultToOffer({...r, legs: [{means_of_transport: 'train'}]}, 'now', 'url').mode, 'train');
});

test('MÁV: second-class total for the whole trip', () => {
	const route = {
		departure: {time: '2027-01-12T06:35:00+01:00'}, arrival: {time: '2027-01-12T09:11:00+01:00'}, travelTimeMin: '156', transfersCount: 0,
		travelClasses: [{name: '1', price: {amount: 5500, currency: {name: 'HUF'}}}, {name: '2', price: {amount: 4060, currency: {name: 'HUF'}}}],
		details: {trainFullName: '860 (BALATON)'},
	};
	const o = mav.routeToOffer(route, 'now');
	assert.equal(o.price, 4060);
	assert.equal(o.currency, 'HUF');
	assert.equal(o.durationMin, 156);
	assert.deepEqual(o.trains, ['860 (BALATON)']);
	assert.equal(mav.routeToOffer({...route, pricingFailed: true}, 'now').price, null);
	const intl = mav.offerBody('008108000', '005510009', '2027-01-12');
	assert.equal(intl.offerkind, '4');
	assert.equal(intl.passangers[0].customerTypeKey, '44');
	assert.equal(mav.offerBody('005510009', '004302725', '2027-01-12').offerkind, '1');
	assert.equal(stationFor({city: 'Vienna'}, 'mav', mav.STATIONS), '008108000');
});

test('Leo Express: Unix times become Prague local time', () => {
	const map = new Map([['praha hl n', {id: '5457076', name: 'Praha hl.n.'}], ['ostrava hl n', {id: '5434364', name: 'Ostrava hl.n.'}]]);
	assert.equal(leo.findStation(map, {city: 'Prague', local: 'Praha'}).id, '5457076');
	assert.equal(leo.findStation(map, {city: 'Brno'}), null);
	const dep = Date.parse('2027-01-12T06:12:00+01:00') / 1000;
	const o = leo.connectionToOffer({departure: dep, arrival: dep + 3 * 3600 + 20 * 60, allowed: true, currency: 'EUR', class_info: [{total: 21.9}, {total: 12.9}], transfers: [], lines: [{}]}, 'now');
	assert.equal(o.price, 12.9);
	assert.equal(o.depart, '2027-01-12T06:12:00+01:00');
	assert.equal(o.durationMin, 200);
	assert.equal(o.changes, 0);
	assert.equal(leo.connectionToOffer({departure: dep, arrival: dep + 60, allowed: false, class_info: {total: 9}}, 'now').price, null);
});

test('Snälltåget: cheapest bundle, nothing when not bookable', () => {
	const route = {
		legs: [{serviceType: {modality: 'SLEEPER_RAIL_SERVICE', name: 'Nattåg'}, departureStation: {departureTimestamp: '2027-01-12T19:30:00+01:00'}, arrivalStation: {arrivalTimestamp: '2027-01-13T08:10:00+01:00'}}],
		bundleAvailability: {availability: true}, bundles: [{price: 899}, {price: 499}],
	};
	const o = snalltaget.routeToOffer(route, 'now');
	assert.equal(o.price, 499);
	assert.equal(o.currency, 'SEK');
	assert.equal(o.mode, 'night train');
	assert.equal(snalltaget.routeToOffer({...route, bundleAvailability: {availability: false}}, 'now').price, null);
});

test('European Sleeper: cheapest bookable fare in euros', () => {
	const avail = {availabilityResult: {availability: {priceClasses: [
		{bookable: true, fareTypes: [{bookable: true, prices: {eur: 79}}, {bookable: false, prices: {eur: 49}}]},
		{bookable: true, fareTypes: [{bookable: true, prices: {eur: 59}}]},
		{bookable: false, fareTypes: [{bookable: true, prices: {eur: 29}}]},
	]}}};
	assert.equal(sleeper.lowestPrice(avail), 59);
	assert.equal(sleeper.lowestPrice({}), null);
	assert.deepEqual(sleeper.tripTimes({departureTime: '2027-01-12T19:12:00', arrivalTime: '2027-01-13T08:40:00'}, '2027-01-12'), {depart: '2027-01-12T19:12:00', arrive: '2027-01-13T08:40:00'});
});

test('time zone helper', () => {
	assert.equal(isoInZone(new Date('2027-07-01T10:00:00Z'), 'Europe/Madrid'), '2027-07-01T12:00:00+02:00');
	assert.equal(isoInZone('nonsense', 'Europe/Madrid'), null);
});

test('coverage table counts train, bus-only and empty legs', async () => {
	const {buildCoverage} = await import('../src/report.js');
	const legA = {from: {city: 'Venice'}, to: {city: 'Florence'}};
	const legB = {from: {city: 'Split'}, to: {city: 'Dubrovnik'}};
	const legC = {from: {city: 'London'}, to: {city: 'Dublin'}};
	const train = makeOffer({operator: 'italo', price: 29.9, mode: 'train'});
	const bus = makeOffer({operator: 'flixbus', price: 15, mode: 'bus'});
	const runs = [{title: 'T', operators: [], legs: [
		{leg: legA, date: '2027-01-12', best: train, results: [{operator: 'italo', label: 'Italo', status: 'ok', offers: [train]}]},
		{leg: legB, date: '2027-01-14', best: bus, results: [{operator: 'flixbus', label: 'FlixBus', status: 'ok', offers: [bus]}]},
		{leg: legC, date: '2027-01-15', best: null, results: [{operator: 'flixbus', label: 'FlixBus', status: 'no_route', offers: []}]},
	]}];
	const md = buildCoverage(runs);
	assert.match(md, /3 legs:\*\* 1 with a live train price, 1 with only a bus price, 1 with no live price/);
	assert.match(md, /€15\.00 FlixBus bus/);
});
