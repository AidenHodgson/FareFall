// Prices every leg of a route file and writes out/results.json plus a
// markdown summary (also added to the GitHub Actions run page).
//
//   node src/run-route.js                       alps-to-rome, three weeks out
//   ROUTE=alps-to-rome START_DATE=2027-01-12 ONLY=db,trenitalia node src/run-route.js

import {readFile, writeFile, mkdir, appendFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {pickAdapters, priceLeg} from './pricer.js';
import {buildMarkdown, legName, cell} from './report.js';
import {addDays} from './util.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

const routeId = process.env.ROUTE || process.argv[2] || 'alps-to-rome';
const route = JSON.parse(await readFile(path.join(root, 'routes', `${routeId}.json`), 'utf8'));
const startDate = process.env.START_DATE || addDays(new Date().toISOString().slice(0, 10), 21);
const adapters = pickAdapters(process.env.ONLY);

if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error(`START_DATE must be YYYY-MM-DD, got ${startDate}`);

console.log(`Pricing ${route.title}: ${route.legs.length} legs from ${startDate} with ${adapters.map((a) => a.label).join(', ')}`);

const legs = [];
for (const [i, leg] of route.legs.entries()) {
	const date = addDays(startDate, leg.dayOffset ?? i);
	const priced = await priceLeg(leg, {date, adapters});
	legs.push(priced);
	console.log(`${legName(leg)} ${date}: ${priced.results.map((r) => `${r.label} ${cell(r)}${r.error ? ` [${r.error}]` : ''}`).join(' | ')}`);
}

const run = {
	route: route.id,
	title: route.title,
	startDate,
	checkedAt: new Date().toISOString(),
	operators: adapters.map((a) => ({name: a.name, label: a.label})),
	legs,
};

const outDir = path.join(root, 'out');
await mkdir(outDir, {recursive: true});
await writeFile(path.join(outDir, 'results.json'), JSON.stringify(run, null, 2));
const md = buildMarkdown(run);
await writeFile(path.join(outDir, 'summary.md'), md);
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, md);
console.log('\n' + md);
