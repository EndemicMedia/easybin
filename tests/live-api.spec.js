const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const config = require('../src/js/config');
const adapters = require('../src/js/ai-provider-adapters');
const { MultiProviderVisionClient } = require('../src/js/ai-vision-client');
const { parseAIResponse } = require('../src/js/ai-response-parser');

const enabled = process.env.EASYBIN_LIVE_API === '1';
const selected = (process.env.EASYBIN_LIVE_PROVIDERS || 'pollinations,openrouter').split(',').map(value => value.trim());
const keyVariables = { pollinations: 'POLLINATIONS_API_KEY', openrouter: 'OPENROUTER_API_KEY' };

test.describe('Opt-in live vision contracts', () => {
    test.skip(!enabled, 'Set EASYBIN_LIVE_API=1 to authorize live requests');

    test.beforeAll(() => {
        for (const provider of selected) {
            expect(Object.keys(keyVariables), 'Unsupported live provider').toContain(provider);
            expect(Boolean(process.env[keyVariables[provider]]), `Missing ${keyVariables[provider]} in process environment`).toBe(true);
        }
        // The production browser client consumes adapters through window.
        global.window = adapters;
    });

    for (const provider of Object.keys(keyVariables)) {
        test(`${provider} returns a valid image classification`, async () => {
            test.skip(!selected.includes(provider), 'Provider not selected');
            const keys = {
                hasKey: name => name === provider,
                getKey: name => name === provider ? process.env[keyVariables[provider]] : null
            };
            const client = new MultiProviderVisionClient(keys);
            const candidates = client.providers.filter(entry => provider === 'pollinations'
                ? entry.name.startsWith('pollinations-')
                : entry.name === 'openrouter-free');
            client.providers = provider === 'pollinations'
                ? (await client.resolvePollinationsProviders(candidates)).slice(0, 1)
                : candidates;
            expect(client.providers, 'No eligible image model available').toHaveLength(1);
            client.providers.forEach(entry => { entry.maxRetries = 0; });

            const image = fs.readFileSync(path.join(__dirname, 'fixtures/plastic-bottle.jpg')).toString('base64');
            const result = await client.analyze(config.AI_VISION_PROMPT, image);
            expect(result.model).toEqual(expect.any(String));
            const parsed = parseAIResponse(result.content);
            expect(Array.isArray(parsed.items)).toBe(true);
            expect(parsed.items.length).toBeGreaterThan(0);
            for (const item of parsed.items) {
                expect(typeof item.itemName).toBe('string');
                expect(item.itemName.trim().length).toBeGreaterThan(0);
                expect(['recyclable', 'organic', 'general-waste', 'hazardous']).toContain(item.primaryBin);
                expect(typeof item.primaryConfidence).toBe('number');
                expect(item.primaryConfidence).toBeGreaterThanOrEqual(0);
                expect(item.primaryConfidence).toBeLessThanOrEqual(1);
            }
        });
    }
});
