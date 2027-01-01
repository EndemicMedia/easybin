const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const config = require('../src/js/config');
const packs = require('../core/packs');
const { scan } = require('../core/scan');

// Spends real Relay quota, so it runs only on request: npm run test:ai
const enabled = process.env.EASYBIN_LIVE_API === '1';

test.describe('Opt-in live vision contract', () => {
    test.skip(!enabled, 'Set EASYBIN_LIVE_API=1 to authorize live requests');

    for (const [fixture, category] of [['battery', 'battery'], ['banana-peel', 'organic']]) {
        test(`Relay names ${fixture} as ${category}`, async () => {
            await packs.load('de');
            const image = fs.readFileSync(path.join(__dirname, 'fixtures', `${fixture}.jpg`)).toString('base64');
            const { items } = await scan(`data:image/jpeg;base64,${image}`, {
                region: 'de', endpoint: config.SCAN_ENDPOINT, model: config.SCAN_MODEL,
                // Outside a browser the Origin header has to be set by hand.
                fetchImpl: (url, init) => fetch(url, { ...init, headers: { ...init.headers, Origin: 'https://endemicmedia.github.io' } })
            });
            expect(items[0].category).toBe(category);
        });
    }
});
