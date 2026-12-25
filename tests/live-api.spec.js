const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const config = require('../src/js/config');
const { RelayVisionClient } = require('../src/js/relay-client');
const { parseAIResponse } = require('../src/js/ai-response-parser');

// Spends real Relay quota, so it runs only on request: npm run test:ai
const enabled = process.env.EASYBIN_LIVE_API === '1';

test.describe('Opt-in live vision contract', () => {
    test.skip(!enabled, 'Set EASYBIN_LIVE_API=1 to authorize live requests');

    for (const [fixture, bin] of [['battery', 'hazardous'], ['banana-peel', 'organic']]) {
        test(`Relay classifies ${fixture} as ${bin}`, async () => {
            const realFetch = global.fetch;
            // Outside a browser the Origin header has to be set by hand.
            global.fetch = (url, init) => realFetch(url, {
                ...init, headers: { ...init.headers, Origin: 'https://endemicmedia.github.io' }
            });
            try {
                const image = fs.readFileSync(path.join(__dirname, 'fixtures', `${fixture}.jpg`)).toString('base64');
                const client = new RelayVisionClient({ endpoint: config.SCAN_ENDPOINT, model: config.SCAN_MODEL });
                const result = await client.analyze(config.AI_VISION_PROMPT, `data:image/jpeg;base64,${image}`, 'en');
                expect(parseAIResponse(result.content).items[0].primaryBin).toBe(bin);
            } finally {
                global.fetch = realFetch;
            }
        });
    }
});
