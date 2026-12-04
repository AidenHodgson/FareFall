// Prices every leg of one or more route files and writes out/results.json plus
// a markdown summary (also added to the GitHub Actions run page).
//
//   node src/run-route.js                              alps-to-rome, three weeks out
//   ROUTE=alps-to-rome START_DATE=2027-01-12 ONLY=db,trenitalia node src/run-route.js
//   ROUTE=classic START_DATE=2027-01-12 node src/run-route.js      all eight classic routes
//   ROUTE=italy-10-days,central-europe node src/run-route.js
//
// Several routes run one after another in the same job, never in parallel, so
// each operator only ever sees one request at a time from us.

import {readFile, writeFile, mkdir, appendFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {pickAdapters, priceLeg} from './pricer.js';
import {buildMarkdown, buildCoverage, legName, cell} from './report.js';
import {addDays} from './util.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

export const CLASSIC = [
	'alps-to-rome', 'london-dublin-edinburgh', 'central-europe', 'poland',
	'balkan-coast', 'italy-10-days', 'spain-portugal', 'benelux-paris',
];

const asked = (process.env.ROUTE || process.argv[2] || 'alps-to-rome').trim();
const routeIds = asked === 'classic' ? CLASSIC : asked.split(',').map((s) => s.trim()).filter(Boolean);
const startDate = process.env.START_DATE || addDays(new Date().toISOString().slice(0, 10), 21);
const adapters = pickAdapters(process.env.ONLY);

if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error(`START_DATE must be YYYY-MM-DD, got ${startDate}`);

const outDir = path.join(root, 'out');
const runs = [];
for (const routeId of routeIds) {
	const route = JSON.parse(await readFile(path.join(root, 'routes', `${routeId}.json`), 'utf8'));
	console.log(`\nPricing ${route.title}: ${route.legs.length} legs from ${startDate} with ${adapters.map((a) => a.label).join(', ')}`);
	const legs = [];
	for (const [i, leg] of route.legs.entries()) {
		const date = addDays(startDate, leg.dayOffset ?? i);
		const priced = await priceLeg(leg, {date, adapters});
		legs.push(priced);
		console.log(`${legName(leg)} ${date}: ${priced.results.map((r) => `${r.label} ${cell(r)}${r.error ? ` [${r.error}]` : ''}`).join(' | ')}`);
	}
	runs.push({
		route: route.id,
		title: route.title,
		startDate,
		checkedAt: new Date().toISOString(),
		operators: adapters.map((a) => ({name: a.name, label: a.label})),
		legs,
	});
	// Saved after every route, so a run that hits the time limit still leaves
	// what it found in the download.
	await save(runs);
}

const md = (runs.length > 1 ? buildCoverage(runs) : '') + runs.map(buildMarkdown).join('\n');
await writeFile(path.join(outDir, 'summary.md'), md);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
console.log('\n' + md);

async function save(list) {
	await mkdir(outDir, {recursive: true});
	await writeFile(path.join(outDir, 'results.json'), JSON.stringify(list.length === 1 ? list[0] : list, null, 2));
}
