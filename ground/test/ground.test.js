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
