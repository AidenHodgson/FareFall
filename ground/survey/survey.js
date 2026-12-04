// Europe operator survey. Test tooling only, not product code.
//
// For each operator: one polite request (two or three where a price search needs a
// session or station lookup), from a cloud server (GitHub Actions), identifying as
// SeatDip. Two kinds of check:
//   price  a real price search for one sample trip, using the request shape the
//          operator's own site uses (taken from open-source clients such as trvl,
//          night-train-apis and mav-dashboard)
//   reach  load the booking site once and see whether a server is let in or gets
//          a bot wall (403/429, captcha, Akamai/DataDome/Cloudflare/Imperva pages)
// Nothing here gets around a block: a refusal is recorded and that operator stops.
//
//   node survey/survey.js            writes out/survey.json and out/survey.md

import {writeFile, mkdir, appendFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const UA = 'SeatDip/0.1 (+https://seatdip.com; alerts@seatdip.com) survey';
const DATE = process.env.SURVEY_DATE || '2027-01-12';
const GAP_MS = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const BLOCK_MARKERS = [
	[/datadome|captcha-delivery/i, 'DataDome'],
	[/_Incapsula_Resource|incapsula/i, 'Imperva'],
	[/cf-chl|challenge-platform|Just a moment\.\.\./i, 'Cloudflare challenge'],
	[/px-captcha|perimeterx/i, 'PerimeterX'],
	[/Access Denied.*Reference #|errors\.edgesuite\.net/is, 'Akamai'],
	[/Zugriff vorübergehend eingeschränkt|Access temporarily restricted/i, 'Bot wall'],
	[/<title>[^<]*(captcha|robot|bot detect)/i, 'Captcha page'],
	[/OPS_BLOCKED/, 'DB OPS_BLOCKED'],
];

function blockReason(status, text = '', headers = {}) {
	for (const [re, name] of BLOCK_MARKERS) if (re.test(text.slice(0, 20000))) return name;
	if ([401, 403, 407, 429, 451, 452].includes(status)) {
		const server = headers.server || '';
		return `HTTP ${status}${server ? ` (${server})` : ''}`;
	}
	return null;
}

async function req(url, {method = 'GET', headers = {}, body, json} = {}) {
	const h = {'User-Agent': UA, 'Accept': json === false ? 'text/html,*/*' : 'application/json, text/plain, */*', 'Accept-Language': 'en', ...headers};
	if (json && body !== undefined) h['Content-Type'] = 'application/json';
	const res = await fetch(url, {
		method, headers: h,
		body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
		redirect: 'follow',
		signal: AbortSignal.timeout(25000),
	});
	const text = await res.text();
	let data = null;
	try { data = JSON.parse(text); } catch {}
	const hdrs = Object.fromEntries(res.headers.entries());
	return {status: res.status, ok: res.ok, text, data, headers: hdrs, setCookie: res.headers.getSetCookie?.() ?? []};
}

class Blocked extends Error {
	constructor(why) { super(why); this.name = 'Blocked'; }
}
function must(r, what) {
	const why = blockReason(r.status, r.text, r.headers);
	if (why) throw new Blocked(`${what}: ${why}`);
	if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${r.text.replace(/\s+/g, ' ').slice(0, 160)}`);
	return r;
}

// Every positive number under a price-looking key, anywhere in the answer.
const PRICE_KEY = /^(price|prices|amount|total|totalprice|pricefrom|creditpricefrom|minprice|lowestprice|fare|value|grossprice|bestprice)$/i;
export function findPrices(node, out = [], key = '', underPrice = false) {
	if (node == null) return out;
	const hit = PRICE_KEY.test(key) || underPrice;
	if (typeof node === 'number') {
		if (hit && node > 0 && node < 100000) out.push(node);
		return out;
	}
	if (typeof node === 'string') {
		if (hit && /^\d+(\.\d+)?$/.test(node) && Number(node) > 0) out.push(Number(node));
		return out;
	}
	if (Array.isArray(node)) { for (const v of node) findPrices(v, out, key, underPrice); return out; }
	// {eur: 59} under a "prices" key: the children are amounts by currency
	const priceMap = /^prices?$/i.test(key);
	if (typeof node === 'object') for (const [k, v] of Object.entries(node)) findPrices(v, out, k, priceMap && /^[a-z]{3}$/i.test(k));
	return out;
}
const priced = (data, currency, extra = '') => {
	const ps = findPrices(data);
	return ps.length
		? {result: 'prices', low: Math.min(...ps), currency, count: ps.length, note: extra}
		: {result: 'no_prices', note: `answered, but no price found${extra ? `; ${extra}` : ''}`, sample: JSON.stringify(data ?? null).slice(0, 600)};
};

// ---------------------------------------------------------------------------
// Real price searches
// ---------------------------------------------------------------------------

const PRICE_PROBES = [
	{id: 'italo', name: 'Italo', country: 'IT', trip: 'Milano Centrale → Roma Termini', async run() {
		const login = must(await req('https://biglietti.italotreno.com/api/login', {method: 'POST', json: true, body: {isAnonymous: true, workingId: randomUUID()}, headers: {Origin: 'https://biglietti.italotreno.com'}}), 'login');
		const tok = login.setCookie.map((c) => c.match(/^BIGSessionToken=([^;]+)/)?.[1]).find(Boolean);
		if (!tok) return {result: 'no_prices', note: 'login answered but gave no session token'};
		await sleep(GAP_MS);
		const start = must(await req('https://api-biglietti.italotreno.com/api/v1/booking', {method: 'POST', json: true, headers: {Authorization: `Bearer ${tok}`, Origin: 'https://biglietti.italotreno.com'}, body: {
			isRoundTrip: false, departureStation: 'MC_', arrivalStation: 'RMT', departureDate: DATE, promoCode: '', passengersAges: null,
			seniorPassengers: 0, adultPassengers: 1, youngPassengers: 0, childPassengers: 0, culture: 'it-IT', referrerURL: '', promocodeAlias: '',
			hasPet: false, showBestPrices: true, showPrivateOffers: false, employeeOffer: null, portalType: 'B2C', isExclusive: false, flowType: 'Booking'}}), 'search');
		const op = start.data?.operationId;
		if (!op) return {result: 'no_prices', note: 'search answered without an operation id'};
		for (let i = 0; i < 6; i++) {
			await sleep(2000);
			const st = must(await req(`https://api-biglietti.italotreno.com/api/v1/booking/status/${op}`, {headers: {Authorization: `Bearer ${tok}`}}), 'status');
			if (st.data?.trips?.length) return priced(st.data.trips, 'EUR');
		}
		return {result: 'no_prices', note: 'no trips after 6 polls'};
	}},
	{id: 'renfe', name: 'Renfe', country: 'ES', trip: 'Madrid Atocha → Barcelona Sants', async run() {
		const r = must(await req('https://wsrestcorp.renfe.es/api/wsrviajeros/vhi_priceCalendar', {method: 'POST', json: true, body: {originId: '60000', destinyId: '71801', initDate: DATE, endDate: DATE, salesChannel: {codApp: 'VLP'}}}), 'price calendar');
		return priced(r.data?.journeysPriceCalendar ?? r.data, 'EUR', 'price calendar (cheapest per day)');
	}},
	{id: 'regiojet', name: 'RegioJet', country: 'CZ', trip: 'Prague → Vienna', async run() {
		const loc = must(await req('https://brn-ybus-pubapi.sa.cz/restapi/consts/locations', {headers: {'X-Lang': 'en'}}), 'locations');
		const cities = (loc.data ?? []).flatMap((c) => c.cities ?? []);
		const find = (n) => cities.find((c) => new RegExp(`^${n}$`, 'i').test(c.name))?.id;
		const from = find('Prague'), to = find('Vienna');
		if (!from || !to) return {result: 'no_prices', note: 'city ids not found'};
		await sleep(GAP_MS);
		const r = must(await req(`https://brn-ybus-pubapi.sa.cz/restapi/routes/search/simple?fromLocationId=${from}&toLocationId=${to}&fromLocationType=CITY&toLocationType=CITY&departureDate=${DATE}&tariffs=REGULAR`, {headers: {'X-Currency': 'EUR', 'X-Lang': 'en'}}), 'search');
		return priced(r.data?.routes ?? r.data, 'EUR');
	}},
	{id: 'flixbus', name: 'FlixBus / FlixTrain', country: 'EU', trip: 'Berlin → Prague', async run() {
		const city = async (q) => {
			const r = must(await req(`https://global.api.flixbus.com/search/autocomplete/cities?q=${encodeURIComponent(q)}&lang=en&country=de&flixbus_cities_only=false`), 'cities');
			return (r.data ?? [])[0]?.id;
		};
		const from = await city('Berlin'); await sleep(GAP_MS);
		const to = await city('Prague'); await sleep(GAP_MS);
		if (!from || !to) return {result: 'no_prices', note: 'city ids not found'};
		const d = DATE.split('-').reverse().join('.');
		const r = must(await req(`https://global.api.flixbus.com/search/service/v4/search?from_city_id=${from}&to_city_id=${to}&departure_date=${d}&products=${encodeURIComponent('{"adult":1}')}&currency=EUR&search_by=cities&sort=price`), 'search');
		const totals = Object.values(r.data?.trips?.[0]?.results ?? {}).map((x) => x?.price?.total).filter((x) => x > 0);
		return totals.length ? {result: 'prices', low: Math.min(...totals), currency: 'EUR', count: totals.length} : priced(r.data, 'EUR');
	}},
	{id: 'snalltaget', name: 'Snälltåget', country: 'SE', trip: 'Stockholm → Malmö', async run() {
		const t = must(await req('https://www.snalltaget.se/token/v2'), 'guest token');
		const tok = t.data?.access_token;
		if (!tok) return {result: 'no_prices', note: 'no guest token'};
		await sleep(GAP_MS);
		const r = must(await req('https://apiv2.snalltaget.se/orientation/searchjourney', {method: 'POST', json: true, headers: {Authorization: `Bearer ${tok}`}, body: {
			origin: '740000001', destination: 'Malmö C', departure: DATE, oppositedate: null, passengers: [{type: 'AD'}], travelWithpet: false}}), 'search');
		return priced(r.data?.offer ?? r.data, 'SEK');
	}},
	{id: 'europeansleeper', name: 'European Sleeper', country: 'NL/BE/DE/CZ', trip: 'Amsterdam → Prague (night)', async run() {
		const api = 'https://europeansleeperprod-api.azurewebsites.net';
		const s = must(await req(`${api}/api/search/trains`, {method: 'POST', json: true, headers: {Origin: 'https://booking.europeansleeper.eu'}, body: {
			fromLocationId: '8400058', toLocationId: '5457076', departureDate: `${DATE}T00:00:00.000Z`, returnDate: null, passengerTypes: [72], bicycleCount: 0, petsCount: 0}}), 'search');
		const trips = (s.data?.routeSearchResults ?? []).flatMap((x) => (x.searchResultOutward ?? []).map((d) => ({routeId: d.routeId, ...d.trip}))).filter((t) => t.trainNumber);
		if (!trips.length) return {result: 'no_prices', note: 'timetable answered but no train found that week'};
		const t = trips.find((x) => x.bookable) ?? trips[0];
		await sleep(GAP_MS);
		const a = must(await req(`${api}/api/search/availability`, {method: 'POST', json: true, headers: {Origin: 'https://booking.europeansleeper.eu'}, body: {
			trainRouteId: t.routeId, fromLocationId: '8400058', toLocationId: '5457076', passengerTypes: [72], trainNumber: t.trainNumber, travelDate: t.travelDate, bicycleCount: 0, connectingTrainSelection: null}}), 'availability');
		return priced(a.data, 'EUR', `train ${t.trainNumber} on ${t.travelDate}`);
	}},
	{id: 'mav', name: 'MÁV', country: 'HU', trip: 'Budapest-Déli → Keszthely', async run() {
		const r = must(await req('https://jegy-a.mav.hu/IK_API_PROD/api/OfferRequestApi/GetOfferRequest', {method: 'POST', json: true, headers: {Origin: 'https://jegy.mav.hu', Referer: 'https://jegy.mav.hu/', UserSessionId: "''"}, body: {
			offerkind: '1', startStationCode: '005510009', innerStationsCodes: [], endStationCode: '005504747', modalities: [100, 200, 109],
			passangers: [{passengerCount: 1, passengerId: 0, customerTypeKey: 'HU_44_025-065', customerDiscountsKeys: []}],
			isOneWayTicket: true, isTravelEndTime: false, isSupplementaryTicketsOnly: false, hasHungaryPass: false,
			travelStartDate: `${DATE}T06:00:00+01:00`, travelReturnDate: `${DATE}T06:00:00+01:00`, selectedServices: [52], selectedSearchServices: ['BUDAPESTI_HELYI_KOZLEKEDESSEL'],
			eszkozSzamok: [], isOfDetailedSearch: false, isFromTimeTable: false}}), 'offer request');
		return priced(r.data?.route ?? r.data, 'HUF');
	}},
	{id: 'leoexpress', name: 'Leo Express', country: 'CZ/SK/PL', trip: 'Praha hl.n. → Ostrava hl.n.', async run() {
		const query = `query ($from: String, $to: String, $date: String, $persons: [RateArgument], $currency: String, $locale: String, $platform: String) {
			searchResults(from: $from, to: $to, date: $date, persons: $persons, currency: $currency, locale: $locale, platform: $platform) {
				return_code return_msg connections { departure class_info { record_id total } } } }`;
		const d = DATE.split('-').reverse().join('.');
		const r = must(await req('https://graph.leoexpress.com/le', {method: 'POST', json: true, body: {query, variables: {
			from: '5457076', to: '5434364', date: d, persons: [{name: 'adult', cards: []}], currency: 'EUR', locale: 'en', platform: 'website'}}}), 'search');
		if (r.data?.errors?.length) return {result: 'no_prices', note: r.data.errors[0].message?.slice(0, 200)};
		return priced(r.data?.data?.searchResults?.connections, 'EUR');
	}},
];

// Official / open data endpoints (timetables or keyed price APIs)
const OPEN_PROBES = [
	{id: 'transitous', name: 'Transitous (open timetables, all of Europe)', country: 'EU', trip: 'Munich → Innsbruck times', async run() {
		const r = must(await req(`https://api.transitous.org/api/v1/plan?fromPlace=48.1402,11.5586&toPlace=47.2632,11.4009&time=${DATE}T07:00:00Z&numItineraries=3`), 'plan');
		const n = r.data?.itineraries?.length ?? 0;
		return {result: n ? 'timetable' : 'no_prices', note: `${n} itineraries, timetable only (no prices)`};
	}},
	{id: 'entur', name: 'Entur (Norway national journey planner)', country: 'NO', trip: 'API reachability', async run() {
		const r = must(await req('https://api.entur.io/journey-planner/v3/graphql', {method: 'POST', json: true, headers: {'ET-Client-Name': 'seatdip-survey'}, body: {query: '{__typename}'}}), 'graphql');
		return {result: 'timetable', note: `official open API answered (${r.status}); timetables, fares need a partner agreement`};
	}},
	{id: 'ns', name: 'NS (Dutch railways) official API', country: 'NL', trip: 'Amsterdam → Utrecht', async run() {
		const r = await req('https://gateway.apiportal.ns.nl/reisinformatie-api/api/v3/trips?fromStation=ASD&toStation=UT');
		if (r.status === 401) return {result: 'needs_key', note: 'official API answered 401: needs a free NS API portal key (includes fares)'};
		must(r, 'trips');
		return priced(r.data, 'EUR');
	}},
];

// ---------------------------------------------------------------------------
// Is a server let in at all? (one page load each)
// ---------------------------------------------------------------------------

const REACH = [
	['eurostar_api', 'Eurostar booking API', 'UK/FR/BE/NL', 'https://site-api.eurostar.com/gateway'],
	['vr_api', 'VR (Finland) price API', 'FI', 'https://www.vr.fi/api/trpc/station.getStations?batch=1&input=%7B%7D'],
	['db', 'Deutsche Bahn', 'DE', 'https://int.bahn.de/en'],
	['oebb', 'ÖBB', 'AT', 'https://shop.oebbtickets.at/en/ticket'],
	['westbahn', 'Westbahn', 'AT', 'https://westbahn.at/en/'],
	['sbb', 'SBB website', 'CH', 'https://www.sbb.ch/en'],
	['trenitalia', 'Trenitalia website', 'IT', 'https://www.trenitalia.com/en.html'],
	['trenord', 'Trenord (Lombardy regional)', 'IT', 'https://www.trenord.it/en/'],
	['sncf', 'SNCF Connect', 'FR', 'https://www.sncf-connect.com/en-en/'],
	['ouigo', 'Ouigo', 'FR/ES', 'https://www.ouigo.com/'],
	['eurostar', 'Eurostar', 'UK/FR/BE/NL', 'https://www.eurostar.com/uk-en'],
	['sncb', 'SNCB (Belgium)', 'BE', 'https://www.belgiantrain.be/en'],
	['cfl', 'CFL (Luxembourg)', 'LU', 'https://www.cfl.lu/en-gb'],
	['ns_web', 'NS website', 'NL', 'https://www.ns.nl/en'],
	['renfe_web', 'Renfe website', 'ES', 'https://www.renfe.com/es/en'],
	['iryo', 'Iryo', 'ES', 'https://iryo.eu/en/home'],
	['cp', 'CP (Portugal)', 'PT', 'https://www.cp.pt/passageiros/en'],
	['nationalrail', 'National Rail (UK)', 'UK', 'https://www.nationalrail.co.uk/'],
	['lner', 'LNER (UK)', 'UK', 'https://www.lner.co.uk/'],
	['trainline', 'Trainline (reseller)', 'UK/EU', 'https://www.thetrainline.com/'],
	['irishrail', 'Irish Rail', 'IE', 'https://www.irishrail.ie/en-ie/'],
	['stena', 'Stena Line (ferries)', 'UK/IE', 'https://www.stenaline.co.uk/'],
	['irishferries', 'Irish Ferries', 'UK/IE', 'https://www.irishferries.com/uk-en/'],
	['dsb', 'DSB (Denmark)', 'DK', 'https://www.dsb.dk/en/'],
	['sj', 'SJ (Sweden)', 'SE', 'https://www.sj.se/en'],
	['vy', 'Vy (Norway)', 'NO', 'https://www.vy.no/en'],
	['vr', 'VR (Finland)', 'FI', 'https://www.vr.fi/en'],
	['cd', 'České dráhy (Czechia)', 'CZ', 'https://www.cd.cz/en/'],
	['zssk', 'ZSSK (Slovakia)', 'SK', 'https://www.zssk.sk/en/'],
	['pkp', 'PKP Intercity (Poland)', 'PL', 'https://www.intercity.pl/en/'],
	['pkp_api', 'PKP Intercity booking API', 'PL', 'https://api-gateway.intercity.pl/'],
	['polregio', 'Polregio (Poland regional)', 'PL', 'https://polregio.pl/en/'],
	['mav_web', 'MÁV website', 'HU', 'https://jegy.mav.hu/'],
	['sz', 'Slovenske železnice', 'SI', 'https://potniski.sz.si/en/'],
	['hzpp', 'HŽPP (Croatia)', 'HR', 'https://www.hzpp.hr/en'],
	['cfr', 'CFR Călători (Romania)', 'RO', 'https://bilete.cfrcalatori.ro/en-GB'],
	['bdz', 'BDŽ (Bulgaria)', 'BG', 'https://www.bdz.bg/en'],
	['hellenic', 'Hellenic Train (Greece)', 'GR', 'https://www.hellenictrain.gr/en'],
	['ltg', 'LTG Link (Lithuania)', 'LT', 'https://ltglink.lt/en'],
	['pv', 'Pasažieru vilciens (Latvia)', 'LV', 'https://www.pv.lv/en/'],
	['elron', 'Elron (Estonia)', 'EE', 'https://elron.ee/en'],
	['srbijavoz', 'Srbija Voz (Serbia)', 'RS', 'https://srbijavoz.rs/'],
	['blablacarbus', 'BlaBlaCar Bus', 'EU', 'https://www.blablacar.co.uk/bus'],
	['alsa', 'Alsa (Spain buses)', 'ES', 'https://www.alsa.com/en/web/bus/home'],
];

async function reach([id, name, country, url]) {
	const r = await req(url, {json: false});
	const why = blockReason(r.status, r.text, r.headers);
	const server = r.headers.server || r.headers['x-powered-by'] || '';
	const cdn = [r.headers['cf-ray'] && 'Cloudflare', r.headers['x-akamai-transformed'] && 'Akamai', /akamai/i.test(server) && 'Akamai', r.headers['x-datadome'] && 'DataDome', r.headers['x-iinfo'] && 'Imperva'].filter(Boolean)[0] || '';
	if (why) return {id, name, country, kind: 'reach', result: 'blocked', note: `${why}${cdn && !why.includes(cdn) ? `, ${cdn}` : ''}`};
	if (!r.ok) return {id, name, country, kind: 'reach', result: 'error', note: `HTTP ${r.status}`};
	return {id, name, country, kind: 'reach', result: 'reachable', note: `HTTP ${r.status}${cdn ? `, behind ${cdn}` : ''}`};
}

async function runProbe(p, kind) {
	const started = Date.now();
	try {
		const out = await p.run();
		return {id: p.id, name: p.name, country: p.country, trip: p.trip, kind, ms: Date.now() - started, ...out};
	} catch (e) {
		const blocked = e.name === 'Blocked';
		return {id: p.id, name: p.name, country: p.country, trip: p.trip, kind, ms: Date.now() - started,
			result: blocked ? 'blocked' : 'error', note: (e.name === 'TimeoutError' ? 'timed out' : `${e.message}${e.cause?.code ? ` (${e.cause.code})` : ''}${e.cause?.message && !e.cause?.code ? ` (${e.cause.message})` : ''}`).slice(0, 300)};
	}
}

function markdown(rows) {
	const icon = {prices: '✅ prices', timetable: '🕒 times only', needs_key: '🔑 needs free key', reachable: '🟢 site loads', no_prices: '🟡 answered, no price', blocked: '⛔ blocked', error: '⚠️ error'};
	const lines = [`## Europe operator survey (${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC, trips on ${DATE})`, ''];
	for (const [title, kind] of [['Real price searches', 'price'], ['Official and open data', 'open'], ['Can a server load the booking site?', 'reach']]) {
		const list = rows.filter((r) => r.kind === kind);
		lines.push(`### ${title}`, '', '| Operator | Country | Result | Detail |', '|---|---|---|---|');
		for (const r of list) {
			const detail = r.result === 'prices' ? `from ${r.low} ${r.currency} (${r.count} prices) on ${r.trip}${r.note ? `; ${r.note}` : ''}` : `${r.trip ? `${r.trip}: ` : ''}${r.note ?? ''}`;
			lines.push(`| ${r.name} | ${r.country} | ${icon[r.result] ?? r.result} | ${detail.replace(/\|/g, '/')} |`);
		}
		lines.push('');
	}
	return lines.join('\n');
}

const here = path.dirname(fileURLToPath(import.meta.url));
const only = (process.env.ONLY || '').split(',').map((s) => s.trim()).filter(Boolean);
const want = (id) => !only.length || only.includes(id);

const rows = [];
for (const p of PRICE_PROBES) if (want(p.id)) { rows.push(await runProbe(p, 'price')); console.log(JSON.stringify(rows.at(-1))); await sleep(GAP_MS); }
for (const p of OPEN_PROBES) if (want(p.id)) { rows.push(await runProbe(p, 'open')); console.log(JSON.stringify(rows.at(-1))); await sleep(GAP_MS); }
for (const r of REACH) if (want(r[0])) {
	let row;
	try { row = await reach(r); } catch (e) { row = {id: r[0], name: r[1], country: r[2], kind: 'reach', result: 'error', note: e.name === 'TimeoutError' ? 'timed out' : `${e.message}${e.cause?.code ? ` (${e.cause.code})` : ''}`.slice(0, 200)}; }
	rows.push(row); console.log(JSON.stringify(row)); await sleep(800);
}

const outDir = path.join(here, '..', 'out');
await mkdir(outDir, {recursive: true});
await writeFile(path.join(outDir, 'survey.json'), JSON.stringify({date: DATE, ranAt: new Date().toISOString(), rows}, null, 2));
const md = markdown(rows);
await writeFile(path.join(outDir, 'survey.md'), md);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
console.log('\n' + md);
