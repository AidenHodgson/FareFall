// Renfe, Spain's national railway, through the price calendar its booking site
// uses. No key. The calendar tells us the cheapest fare for each day, not which
// train it is on, so the offer has a price but no times (dayLow). Renfe only
// sells about a month ahead; later dates come back with nothing on sale.

import {fetchJson, stationFor, stopOnRefusal} from '../util.js';
import {makeOffer} from '../offer.js';

export const name = 'renfe';
export const label = 'Renfe';
export const covers = ['ES'];
const URL = 'https://wsrestcorp.renfe.es/api/wsrviajeros/vhi_priceCalendar';
const BOOK_URL = 'https://www.renfe.com/es/en';

// Renfe's numeric station ids, by city (the main long-distance station).
export const STATIONS = {
	madrid: '60000', 'madrid atocha': '60000', 'madrid puerta de atocha': '60000',
	barcelona: '71801', 'barcelona sants': '71801',
	seville: '51300', sevilla: '51300', 'sevilla santa justa': '51300',
	valencia: '65000', malaga: '61400', cordoba: '51600', granada: '61500',
	zaragoza: '65100', alicante: '65200', bilbao: '70200', valladolid: '62200',
	toledo: '60901', tarragona: '71500', cadiz: '51100', salamanca: '63200',
	'san sebastian': '70100', donostia: '70100', pamplona: '70600', murcia: '65300',
	'santiago de compostela': '36205',
};

export function calendarToOffer(entry, checkedAt) {
	if (!entry?.minPriceAvailable) return null;
	return makeOffer({
		operator: name,
		price: entry.minPrice,
		currency: 'EUR',
		dayLow: true,
		bookUrl: BOOK_URL,
		checkedAt,
	});
}

async function search(leg, {date}) {
	const from = stationFor(leg.from, name, STATIONS);
	const to = stationFor(leg.to, name, STATIONS);
	if (!from || !to) return {status: 'not_found', note: `no Renfe station for ${from ? leg.to.city : leg.from.city}`};
	const data = await fetchJson(URL, {
		method: 'POST',
		headers: {'Content-Type': 'application/json', 'Accept': 'application/json'},
		body: JSON.stringify({originId: from, destinyId: to, initDate: date, endDate: date, salesChannel: {codApp: 'VLP'}}),
	});
	const days = data?.journeysPriceCalendar ?? [];
	const day = days.find((d) => String(d.date ?? '').startsWith(date)) ?? days[0];
	const matched = {from: data?.origin?.name ?? from, to: data?.destination?.name ?? to};
	const offer = calendarToOffer(day, new Date().toISOString());
	if (!offer) {
		return {status: 'no_price', matched, offers: [], note: day ? 'nothing on sale for that day yet (Renfe sells about a month ahead)' : 'no trains that day'};
	}
	return {status: 'ok', matched, offers: [offer], note: 'cheapest fare of the day; Renfe does not say which train'};
}

export const priceLeg = stopOnRefusal(label, search);
