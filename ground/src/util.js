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
	return {status: res.status, ok: res.ok, text: await res.text()};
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
