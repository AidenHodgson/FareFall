// Turns priced legs into a readable markdown summary (for the GitHub run page).

const SYMBOL = {EUR: '€', CHF: 'CHF ', GBP: '£'};
const WHOLE = new Set(['HUF', 'CZK', 'SEK', 'NOK', 'DKK']);

export function money(price, currency) {
	if (price == null) return '';
	const sym = SYMBOL[currency] ?? `${currency} `;
	return `${sym}${WHOLE.has(currency) ? Math.round(price) : price.toFixed(2)}`;
}

export function legName(leg) {
	return `${leg.from.city ?? leg.from.name} → ${leg.to.city ?? leg.to.name}`;
}

function shortDate(iso) {
	return new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
}

function hhmm(iso) {
	if (!iso) return '?';
	const m = String(iso).match(/T(\d{2}:\d{2})/);
	return m ? m[1] : '?';
}

function hours(min) {
	if (min == null) return '';
	return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`;
}

// One table cell per operator.
export function cell(result) {
	switch (result.status) {
		case 'ok': {
			const priced = result.offers.filter((o) => o.price != null);
			const full = priced.filter((o) => !o.partialFare);
			const pool = full.length ? full : priced;
			const low = pool.reduce((a, b) => (b.price < a.price ? b : a));
			const star = full.length ? '' : '*';
			return `${money(low.price, low.currency)}${star} (${priced.length})`;
		}
		case 'no_price': return 'no price';
		case 'not_found': return 'stop not found';
		case 'needs_key': return 'needs key';
		case 'blocked': return 'blocked';
		case 'no_route': return 'none that day';
		default: return 'error';
	}
}

// Only the operators that were asked about at least one leg get a column.
function askedOperators(run) {
	return run.operators.filter((o) => run.legs.some((p) => p.results.some((r) => r.operator === o.name)));
}

// What kinds of transport a leg has a live, full-trip price for.
export function legModes(priced) {
	const modes = new Set();
	for (const r of priced.results) {
		if (r.status !== 'ok') continue;
		for (const o of r.offers ?? []) if (o.price != null && !o.partialFare) modes.add(o.mode ?? 'train');
	}
	return modes;
}

// One table across several routes: which legs we can price live, and how.
export function buildCoverage(runs) {
	const lines = ['## Coverage across all routes', ''];
	lines.push('| Route | Leg | Day | Cheapest | Live prices from | Blocked or failed |');
	lines.push('|---|---|---|---|---|---|');
	let train = 0, busOnly = 0, none = 0, total = 0;
	for (const run of runs) {
		for (const p of run.legs) {
			total++;
			const modes = legModes(p);
			if (modes.has('train') || modes.has('night train')) train++;
			else if (modes.size) busOnly++;
			else none++;
			const live = p.results.filter((r) => r.status === 'ok' && (r.offers ?? []).some((o) => o.price != null && !o.partialFare)).map((r) => r.label);
			const bad = p.results.filter((r) => ['blocked', 'error'].includes(r.status)).map((r) => `${r.label} (${r.status})`);
			const best = p.best ? `${money(p.best.price, p.best.currency)} ${p.results.find((r) => r.operator === p.best.operator)?.label ?? p.best.operator}${p.best.mode && p.best.mode !== 'train' ? ` ${p.best.mode}` : ''}` : 'none';
			lines.push(`| ${run.title} | ${legName(p.leg)} | ${shortDate(p.date)} | ${best} | ${live.join(', ') || 'none'} | ${bad.join(', ') || ''} |`);
		}
	}
	lines.push('');
	lines.push(`**${total} legs:** ${train} with a live train price, ${busOnly} with only a bus price, ${none} with no live price.`);
	lines.push('');
	return lines.join('\n') + '\n';
}

export function buildMarkdown(run) {
	const ops = askedOperators(run);
	const lines = [];
	lines.push(`## ${run.title}`);
	lines.push('');
	lines.push(`Checked ${run.checkedAt.slice(0, 16).replace('T', ' ')} UTC. One leg per day from ${run.startDate}, second class, one adult, no railcards.`);
	lines.push('');
	lines.push(`| Leg | Day | ${ops.map((o) => o.label).join(' | ')} | Cheapest |`);
	lines.push(`|---|---|${ops.map(() => '---').join('|')}|---|`);
	for (const p of run.legs) {
		const cells = ops.map((o) => {
			const r = p.results.find((x) => x.operator === o.name);
			return r ? cell(r) : 'n/a';
		});
		const best = p.best ? `${money(p.best.price, p.best.currency)} ${ops.find((o) => o.name === p.best.operator)?.label ?? p.best.operator}` : 'none';
		lines.push(`| ${legName(p.leg)} | ${shortDate(p.date)} | ${cells.join(' | ')} | ${best} |`);
	}
	lines.push('');
	lines.push('n/a means that operator does not sell either end of the leg, so it was not asked. Numbers in brackets are how many priced trains came back. * means that price only covers part of the trip or cannot be bought as one ticket, so it never counts as cheapest.');
	lines.push('');

	const okCount = ops.map((o) => ({
		label: o.label,
		ok: run.legs.filter((p) => p.results.find((r) => r.operator === o.name)?.status === 'ok').length,
	}));
	lines.push(`**Coverage:** ${okCount.map((c) => `${c.label} ${c.ok}/${run.legs.length}`).join(', ')}`);
	lines.push('');

	lines.push('### Details');
	for (const p of run.legs) {
		lines.push('');
		lines.push(`**${legName(p.leg)}** (${p.date})`);
		for (const r of p.results) {
			const bits = [`- ${r.label}: ${r.status}`];
			if (r.matched) bits.push(`matched "${r.matched.from}" to "${r.matched.to}"`);
			if (r.mode) bits.push(`${r.mode} search`);
			bits.push(`${(r.ms / 1000).toFixed(1)}s`);
			lines.push(bits.join(', '));
			if (r.error) lines.push(`  - error: ${r.error}`);
			if (r.note) lines.push(`  - note: ${r.note}`);
			const priced = (r.offers ?? []).filter((o) => o.price != null).sort((a, b) => (a.partialFare - b.partialFare) || (a.price - b.price)).slice(0, 3);
			for (const o of priced) {
				const trains = o.trains.length ? ` ${o.trains.join(' + ')}` : '';
				const changes = o.changes == null ? '' : `, ${o.changes} change${o.changes === 1 ? '' : 's'}`;
				if (o.dayLow) {
					lines.push(`  - ${money(o.price, o.currency)}: cheapest fare that day (the operator does not say which train)`);
					continue;
				}
				const by = o.mode && o.mode !== 'train' ? ` by ${o.mode}` : '';
				lines.push(`  - ${money(o.price, o.currency)}${o.partialFare ? ' (partial or not buyable)' : ''}: ${hhmm(o.depart)} to ${hhmm(o.arrive)}${by}, ${hours(o.durationMin)}${changes}${trains}`);
			}
		}
	}
	return lines.join('\n') + '\n';
}
