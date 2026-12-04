// MÁV, Hungary's national railway, through the API its own ticket site
// (jegy.mav.hu) uses. No key. Sells Hungarian trains and the international
// trains to and from Hungary (Vienna, Bratislava, Belgrade and more).

import {fetchJson, stationFor, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'mav';
export const label = 'MÁV';
export const covers = ['HU'];
const URL = 'https://jegy-a.mav.hu/IK_API_PROD/api/OfferRequestApi/GetOfferRequest';
const BOOK_URL = 'https://jegy.mav.hu/';
const HEADERS = {'Accept': 'application/json', 'Content-Type': 'application/json', 'Origin': 'https://jegy.mav.hu', 'Referer': 'https://jegy.mav.hu/', 'UserSessionId': "''"};

// MÁV station codes, from its station list. City codes (Budapest, Wien,
// Bratislava) cover every station in that city.
export const STATIONS = {
	budapest: '005510009', 'budapest keleti': '005510017', 'budapest nyugati': '005510033', 'budapest deli': '005501016',
	vienna: '008108000', wien: '008108000', 'wien hbf': '008101003',
	bratislava: '005620000', 'bratislava hl st': '005613206',
	belgrade: '007216050', beograd: '007216050',
	debrecen: '005513912', szeged: '005517228', pecs: '005507294', gyor: '005501289', keszthely: '005504747',
	siofok: '005503350', eger: '005512401', sopron: '004302725', miskolc: '005511387',
	graz: '008103171', ljubljana: '007942300', zagreb: '007872480', prague: '005457076', praha: '005457076',
	warsaw: '005103360', warszawa: '005103360',
};

// Hungarian codes start 0055 (MÁV) or 004 (GYSEV and bus stops).
export const isHungarian = (code) => /^00(55|4)/.test(String(code));

// MÁV wants a different kind of request when either end is abroad: offer kind
// 4, trains only, the international adult type and the second-class ticket.
export function offerBody(from, to, date) {
	const domestic = isHungarian(from) && isHungarian(to);
	return {
		offerkind: domestic ? '1' : '4',
		startStationCode: from, innerStationsCodes: [], endStationCode: to,
		modalities: domestic ? [100, 200, 109] : [100],
		passangers: [{passengerCount: 1, passengerId: 0, customerTypeKey: domestic ? 'HU_44_025-065' : '44', customerDiscountsKeys: []}],
		isOneWayTicket: true, isTravelEndTime: false, isSupplementaryTicketsOnly: false, hasHungaryPass: false,
		travelStartDate: `${date}T00:00:00+01:00`, travelReturnDate: `${date}T00:00:00+01:00`,
		selectedServices: [domestic ? 52 : 50],
		selectedSearchServices: domestic ? ['BUDAPESTI_HELYI_KOZLEKEDESSEL'] : [],
		eszkozSzamok: [], isOfDetailedSearch: !domestic, isFromTimeTable: false,
	};
}

// The second-class price for the whole trip (ticket plus any supplement).
export function routeToOffer(r, checkedAt) {
	const classes = r.travelClasses ?? [];
	const second = classes.find((c) => String(c.name) === '2') ?? classes[0];
	const price = r.pricingFailed || r.orderDisabled ? null : second?.price?.amount;
	const currency = second?.price?.currency?.name ?? 'HUF';
	const train = r.details?.trainFullName ?? r.name ?? null;
	return makeOffer({
		operator: name,
		price,
		currency,
		depart: r.departure?.time ?? null,
		arrive: r.arrival?.time ?? null,
		durationMin: r.travelTimeMin != null ? Number(r.travelTimeMin) || undefined : undefined,
		changes: r.transfersCount ?? null,
		trains: train ? [String(train).trim()] : [],
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

async function search(leg, {date}) {
	const from = stationFor(leg.from, name, STATIONS);
	const to = stationFor(leg.to, name, STATIONS);
	if (!from || !to) return {status: 'not_found', note: `no MÁV station code for ${from ? leg.to.city : leg.from.city}`};
	const data = await fetchJson(URL, {method: 'POST', headers: HEADERS, body: JSON.stringify(offerBody(from, to, date)), timeoutMs: 30000});
	const checkedAt = new Date().toISOString();
	const routes = (data?.route ?? []).filter((r) => String(r.departure?.time ?? '').startsWith(date));
	const offers = routes.map((r) => routeToOffer(r, checkedAt));
	return {
		status: offers.some((o) => o.price != null) ? 'ok' : offers.length ? 'no_price' : 'no_route',
		matched: {from, to},
		offers,
	};
}

export const priceLeg = stopOnRefusal(label, search);
