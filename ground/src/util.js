// Small shared helpers for the ground pricer.

// Every request says who we are and how to reach us, so an operator that
// objects can tell us instead of just blocking.
export const USER_AGENT = 'SeatDip/0.1 (+https://seatdip.com; alerts@seatdip.com)';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// '2027-01-12' plus n days, as another YYYY-MM-DD string.
export function addDays(isoDate, n) {
	const d = new Date(`${isoDate}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

export function minutesBetween(a, b) {
	if (!a || !b) return null;
	const ms = new Date(b) - new Date(a);
	return Number.isFinite(ms) ? Math.round(ms / 60000) : null;
}

// "2h 15min", "2h", "45min", "02:15", "135" -> minutes.
export function parseDuration(text) {
	if (text == null) return null;
	if (typeof text === 'number') return Number.isFinite(text) ? Math.round(text) : null;
	const s = String(text).trim().toLowerCase();
	let m = s.match(/^(\d{1,2}):(\d{2})$/);
	if (m) return Number(m[1]) * 60 + Number(m[2]);
	if (/^\d+$/.test(s)) return Number(s);
	const h = s.match(/(\d+)\s*h/);
	m = s.match(/(\d+)\s*m/);
	if (!h && !m) return null;
	return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
}

export class HttpError extends Error {
	constructor(status, url, snippet) {
		super(`HTTP ${status} from ${new URL(url).host}${snippet ? `: ${snippet}` : ''}`);
		this.name = 'HttpError';
		this.status = status;
	}
}

export async function fetchText(url, {method = 'GET', headers = {}, body, timeoutMs = 20000} = {}) {
	const res = await fetch(url, {
		method,
		headers: {'User-Agent': USER_AGENT, ...headers},
		body,
		signal: AbortSignal.timeout(timeoutMs),
	});
	return {status: res.status, ok: res.ok, text: await res.text(), headers: res.headers};
}

export async function fetchJson(url, opts) {
	const r = await fetchText(url, opts);
	const snippet = r.text.replace(/\s+/g, ' ').slice(0, 240);
	if (!r.ok) throw new HttpError(r.status, url, snippet);
	try {
		return JSON.parse(r.text);
	} catch {
		throw new HttpError(r.status, url, `not JSON: ${snippet}`);
	}
}

// One readable line for any error an adapter throws.
export function describeError(e) {
	if (!e) return 'unknown error';
	if (e.name === 'TimeoutError' || e.name === 'AbortError') return 'timed out';
	const parts = [e.message || String(e)];
	const status = e.statusCode ?? e.response?.status;
	if (status && !parts[0].includes(String(status))) parts.push(`(HTTP ${status})`);
	if (e.cause?.code) parts.push(`[${e.cause.code}]`);
	return parts.join(' ').slice(0, 300);
}

// "Kraków Główny" -> "krakow glowny", for matching place names to station tables.
export function placeKey(s) {
	return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L')
		.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// The station an operator should use for one end of a leg: the route file's own
// value for that operator first, then the adapter's table by city, then by station name.
export function stationFor(place, op, table = {}) {
	if (place?.[op] != null) return place[op];
	for (const k of [place?.city, place?.name]) {
		const hit = table[placeKey(k)];
		if (hit != null) return hit;
	}
	return null;
}

const BLOCK_TEXT = /datadome|captcha|incapsula|cf-chl|just a moment\.\.\.|perimeterx|access denied|OPS_BLOCKED|zugriff vorübergehend/i;

// True when an error is an operator telling us to go away (as opposed to a bug or
// a timeout): 403, 429, 451, 452, or a bot-wall page instead of an answer.
export function looksBlocked(e) {
	return [403, 429, 451, 452].includes(e?.status) || BLOCK_TEXT.test(e?.message ?? '');
}

// Wraps an adapter's search so the first refusal stops that operator for the rest
// of the run. We never retry a refusal or try another of the operator's endpoints.
export function stopOnRefusal(label, search) {
	let refused = false;
	return async (leg, opts) => {
		if (refused) return {status: 'blocked', note: `skipped, ${label} already refused us this run`};
		try {
			return await search(leg, opts);
		} catch (e) {
			if (!looksBlocked(e)) throw e;
			refused = true;
			return {status: 'blocked', note: `${label} refused the request`, error: describeError(e)};
		}
	};
}

// A moment as local ISO time in a time zone: "2027-01-12T06:35:00+01:00".
export function isoInZone(date, timeZone) {
	const d = date instanceof Date ? date : new Date(date);
	if (!Number.isFinite(d.getTime())) return null;
	const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
		timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
		hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'longOffset',
	}).formatToParts(d).map((p) => [p.type, p.value]));
	const offset = (parts.timeZoneName ?? 'GMT').replace('GMT', '') || '+00:00';
	return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset}`;
}
