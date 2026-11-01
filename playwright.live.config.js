const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
    testDir: './tests',
    testMatch: '**/live-api.spec.js',
    fullyParallel: false,
    workers: 1,
    retries: 0,
    timeout: 60000,
    reporter: 'list',
    // API tests must not record Authorization headers in browser traces.
    use: { trace: 'off' }
});
