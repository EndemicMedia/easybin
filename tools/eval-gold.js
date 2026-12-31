/**
 * Runs the gold photos through the real prompt and model and scores the bins.
 * Spends one Relay request per photo: npm run eval  [-- --only=glass,battery]
 */
const fs = require('fs');
const path = require('path');
const { scan } = require('../next/core/scan');
const { binFor, REGIONS } = require('../next/core/rules');
const config = require('../src/js/config');

const GOLD = path.join(__dirname, '..', 'tests', 'gold');
const regions = REGIONS;
const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const out = (process.argv.find(a => a.startsWith('--out=')) || '').slice(6) || path.join(GOLD, 'results.json');

// Outside a browser the Origin header has to be set by hand.
let refused = false; // the service asked for less: do not keep on asking
const fetchImpl = async (url, init) => {
    const response = await fetch(url, { ...init, headers: { ...init.headers, Origin: 'https://endemicmedia.github.io' } });
    refused = refused || response.status === 429;
    return response;
};

async function check(entry) {
    const image = fs.readFileSync(path.join(GOLD, entry.file)).toString('base64');
    const started = Date.now();
    try {
        const { items } = await scan(`data:image/jpeg;base64,${image}`, {
            region: 'de', language: 'en', endpoint: config.SCAN_ENDPOINT, model: config.SCAN_MODEL, fetchImpl
        });
        const seconds = (Date.now() - started) / 1000;
        const [item] = items;
        const ok = {};
        for (const region of regions) ok[region] = binFor(item, region).id === binFor(entry, region).id;
        return { ...entry, seconds, got: item.category, name: item.name, why: item.why, contaminatedGot: item.contaminated, depositGot: item.deposit, items: items.length, ok };
    } catch (error) {
        return { ...entry, seconds: (Date.now() - started) / 1000, error: `${error.code || ''} ${error.message}` };
    }
}

(async () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(GOLD, 'manifest.json'), 'utf8'));
    // Some photos are not in the repository (see tests/gold/README.md).
    const present = manifest.filter(entry => fs.existsSync(path.join(GOLD, entry.file)));
    if (present.length < manifest.length) console.log(`${manifest.length - present.length} photos of the manifest are not here`);
    const todo = present.filter(entry => !only.length || only.includes(entry.category));
    const results = [];
    let next = 0;
    await Promise.all([0, 1].map(async () => {
        while (next < todo.length && !refused) {
            const result = await check(todo[next++]);
            results.push(result);
            console.log(result.error ? `ERR  ${result.file} ${result.error}`
                : `${Object.values(result.ok).every(Boolean) ? 'ok  ' : 'MISS'} ${result.file} expected ${result.category} got ${result.got} (${result.name}) ${result.seconds.toFixed(1)}s`);
        }
    }));
    if (refused) console.log(`stopped by a 429 after ${results.length} of ${todo.length} photos`);
    results.sort((a, b) => a.file.localeCompare(b.file));
    fs.writeFileSync(out, JSON.stringify(results, null, 1));

    const answered = results.filter(r => !r.error);
    const times = answered.map(r => r.seconds).sort((a, b) => a - b);
    console.log(`\nanswered ${answered.length}/${results.length}; median ${times[Math.floor(times.length / 2)]?.toFixed(1)}s`);
    console.log(`exact category ${answered.filter(r => r.got === r.category).length}/${results.length}`);
    for (const region of regions) console.log(`right bin ${region}: ${answered.filter(r => r.ok[region]).length}/${results.length}`);
})();
