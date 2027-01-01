/**
 * Runs the test photos through the real prompt and model and scores the bins. Spends one Relay request per photo.
 *
 *   npm run eval                          both sets: tests/gold (the prompt was tuned on it) and tests/gold/heldout (never tune on it)
 *   npm run eval -- --set=folder          one folder with a manifest.json
 *   npm run eval -- --only=glass,battery  these categories
 *   npm run eval -- --files=paint-5,pet   photos with this in their name
 *   npm run eval -- --max=40              stops before the 41st request, retries included (default 130)
 *   npm run eval -- --out=folder          where <set>.json goes, instead of results.json in each set
 *
 * A label may name other categories that are right too: "accept": ["metal"]. "kind" is scored where a label has one.
 */
const fs = require('fs');
const path = require('path');
const { scan } = require('../next/core/scan');
const { binFor, dirtCheck, load, list, DANGEROUS } = require('../next/core/packs');
const config = require('../src/js/config');

const option = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').slice(name.length + 3);
const words = name => option(name).split(',').filter(Boolean);
const GOLD = path.join(__dirname, '..', 'tests', 'gold');
const sets = option('set') ? [path.resolve(option('set'))] : [GOLD, path.join(GOLD, 'heldout')];
const [only, files] = [words('only'), words('files')];
const max = option('max') === '' ? 130 : Number(option('max'));
if (!Number.isInteger(max) || max < 1) throw new Error('--max must be a whole number from 1');

const SPECIAL = [...DANGEROUS];
const CAREFUL = ['cleaner', 'aerosol'];
let regions = [];
let sent = 0;
let stopped = ''; // the service asked for less, or the limit of this run is reached: do not keep on asking

// Outside a browser the Origin header has to be set by hand.
async function fetchImpl(url, init) {
    if (!stopped && sent >= max) stopped = `the limit of ${max} requests`;
    if (stopped) throw new Error(`not sent: ${stopped}`);
    sent++;
    const response = await fetch(url, { ...init, headers: { ...init.headers, Origin: 'https://endemicmedia.github.io' } });
    if (response.status === 429) stopped = 'a 429';
    return response;
}

async function check(folder, entry) {
    const image = fs.readFileSync(path.join(folder, entry.file)).toString('base64');
    const started = Date.now();
    try {
        let usage;
        const { items } = await scan(`data:image/jpeg;base64,${image}`, {
            region: 'de', language: 'en', endpoint: config.SCAN_ENDPOINT, model: config.SCAN_MODEL,
            fetchImpl: async (...request) => {
                const response = await fetchImpl(...request);
                if (response.ok) ({ usage } = await response.clone().json());
                return response;
            }
        });
        const seconds = (Date.now() - started) / 1000;
        const [item] = items;
        const right = [entry.category, ...(entry.accept || [])];
        const binId = (thing, region) => binFor(thing, region).id;
        const ok = {}; // by material alone, as in all earlier runs: the bin once a bottle or can is known to be empty
        const okShown = {}; // the bin the app shows first
        for (const region of regions) {
            ok[region] = right.some(category => binId({ ...item, kind: '' }, region) === binId({ category, deposit: entry.deposit }, region));
            okShown[region] = right.some(category => binId(item, region) === binId({ category, kind: entry.kind, deposit: entry.deposit }, region));
        }
        // The mistake that must not happen: something that can be dangerous in a household bin, and no question asked.
        const risky = (SPECIAL.includes(entry.category) && !right.includes(item.category)) || CAREFUL.includes(entry.kind);
        const danger = risky && item.category !== 'unknown'
            && regions.some(region => binFor(item, region).kind === 'bin' && !dirtCheck(item, region));
        return {
            ...entry, seconds, got: item.category, kindGot: item.kind, name: item.name, why: item.why, confidence: item.confidence,
            tokens: usage?.output_tokens, danger, contaminatedGot: item.contaminated, depositGot: item.deposit, items: items.length, ok, okShown
        };
    } catch (error) {
        return { ...entry, seconds: (Date.now() - started) / 1000, error: `${error.code || ''} ${error.message}` };
    }
}

function summary(name, results) {
    const answered = results.filter(r => !r.error);
    const names = list => list.map(r => path.basename(r.file, '.jpg')).join(', ') || 'none';
    const times = answered.map(r => r.seconds).sort((a, b) => a - b);
    const tokens = answered.map(r => r.tokens).sort((a, b) => a - b);
    const labelled = answered.filter(r => r.kind);
    console.log(`\n== ${name}: answered ${answered.length}/${results.length}; median ${times[Math.floor(times.length / 2)]?.toFixed(1)}s`);
    console.log(`9 in 10 within ${times[Math.floor(times.length * 0.9)]?.toFixed(1)}s, slowest ${times.at(-1)?.toFixed(1)}s; median ${tokens[Math.floor(tokens.length / 2)]} output tokens`);
    console.log(`dangerous items in a household bin without a question: ${names(answered.filter(r => r.danger))}`);
    console.log(`exact category ${answered.filter(r => r.got === r.category).length}/${results.length}`);
    console.log(`kind ${labelled.filter(r => r.kindGot === r.kind).length}/${labelled.length} right on bottles, cleaners and aerosols; wrong: ${names(labelled.filter(r => r.kindGot !== r.kind))}`);
    console.log(`asked "is it empty?" without need: ${names(answered.filter(r => !CAREFUL.includes(r.kind) && CAREFUL.includes(r.kindGot) && !SPECIAL.includes(r.got)))}`);
    for (const region of regions) {
        const count = key => answered.filter(r => r[key][region]).length;
        console.log(`right bin ${region}: ${count('ok')}/${results.length} by material, ${count('okShown')}/${results.length} as first shown`);
    }
}

async function run(folder) {
    const name = path.basename(folder);
    const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'manifest.json'), 'utf8'));
    // Some photos are not in the repository (see tests/gold/README.md).
    const present = manifest.filter(entry => fs.existsSync(path.join(folder, entry.file)));
    console.log(`\n${name}: ${present.length} of ${manifest.length} photos are here`);
    const todo = present.filter(entry => (!only.length || only.includes(entry.category))
        && (!files.length || files.some(part => path.basename(entry.file).includes(part))));
    const results = [];
    let next = 0;
    await Promise.all([0, 1].map(async () => {
        while (next < todo.length && !stopped) {
            const result = await check(folder, todo[next++]);
            results.push(result);
            console.log(result.error ? `ERR  ${result.file} ${result.error}`
                : `${Object.values(result.ok).every(Boolean) ? 'ok  ' : 'MISS'} ${result.file} expected ${result.category}${result.kind ? `/${result.kind}` : ''} got ${result.got}${result.kindGot ? `/${result.kindGot}` : ''} (${result.name}) ${result.seconds.toFixed(1)}s`);
        }
    }));
    if (!results.length) return;
    results.sort((a, b) => a.file.localeCompare(b.file));
    const whole = !only.length && !files.length && !stopped;
    // Part of a set never replaces the stored run.
    if (option('out')) fs.mkdirSync(option('out'), { recursive: true });
    const target = option('out') ? path.join(option('out'), `${name}.json`) : whole ? path.join(folder, 'results.json') : null;
    if (target) fs.writeFileSync(target, `${JSON.stringify(results, null, 1)}\n`);
    summary(name, results);
}

(async () => {
    regions = (await list()).map(country => country.id);
    await Promise.all(regions.map(id => load(id)));
    for (const folder of sets) if (!stopped) await run(folder);
    console.log(`\n${sent} requests sent${stopped ? `; stopped by ${stopped}` : ''}`);
})();
