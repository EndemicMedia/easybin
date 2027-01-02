const { chromium, devices } = require('playwright');

const url = process.env.PERFORMANCE_URL || 'http://localhost:5050';
const runs = Number(process.env.PERFORMANCE_RUNS || 3);
if (!Number.isInteger(runs) || runs < 1 || runs > 10) {
    throw new Error('PERFORMANCE_RUNS must be an integer between 1 and 10');
}

async function measure(browser, mobile) {
    const context = await browser.newContext(mobile ? devices['Pixel 5'] : devices['Desktop Chrome']);
    try {
        const page = await context.newPage();
        const session = await context.newCDPSession(page);
        await session.send('Network.enable');
        await session.send('Network.setCacheDisabled', { cacheDisabled: true });
        if (mobile) {
            await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
            await session.send('Network.emulateNetworkConditions', {
                offline: false, latency: 150,
                downloadThroughput: 1.6 * 1024 * 1024 / 8,
                uploadThroughput: 750 * 1024 / 8
            });
        }
        const failedRequests = [];
        page.on('requestfailed', request => failedRequests.push({
            url: request.url(), error: request.failure().errorText
        }));
        await page.addInitScript(() => {
            window.auditMetrics = { lcp: null, cls: 0, longTaskBlockingMs: 0 };
            let sessionStart = 0;
            let previousShift = 0;
            let sessionValue = 0;
            for (const type of ['largest-contentful-paint', 'layout-shift', 'longtask']) {
                new PerformanceObserver(list => {
                    for (const entry of list.getEntries()) {
                        if (type === 'largest-contentful-paint') window.auditMetrics.lcp = entry.startTime;
                        if (type === 'longtask') window.auditMetrics.longTaskBlockingMs += Math.max(0, entry.duration - 50);
                        if (type === 'layout-shift' && !entry.hadRecentInput) {
                            if (entry.startTime - previousShift > 1000 || entry.startTime - sessionStart > 5000) {
                                sessionStart = entry.startTime;
                                sessionValue = 0;
                            }
                            previousShift = entry.startTime;
                            sessionValue += entry.value;
                            window.auditMetrics.cls = Math.max(window.auditMetrics.cls, sessionValue);
                        }
                    }
                }).observe({ type, buffered: true });
            }
        });
        await page.goto(url, { waitUntil: 'load', timeout: 60000 });
        await page.locator('#app > *').first().waitFor();
        await page.waitForTimeout(5000);
        const metrics = await page.evaluate(() => {
            const nav = performance.getEntriesByType('navigation')[0];
            return {
                ...window.auditMetrics,
                fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
                ttfb: nav.responseStart - nav.requestStart,
                domContentLoaded: nav.domContentLoadedEventEnd,
                resources: performance.getEntriesByType('resource').map(entry => ({
                    url: entry.name, duration: entry.duration, transferBytes: entry.transferSize
                }))
            };
        });
        return { ...metrics, failedRequests };
    } finally {
        await context.close();
    }
}

async function main() {
    const browser = await chromium.launch();
    try {
        const profiles = [];
        for (const mobile of [false, true]) {
            const samples = [];
            for (let run = 0; run < runs; run++) samples.push(await measure(browser, mobile));
            const median = key => {
                const values = samples.map(sample => sample[key]).filter(value => value !== null).sort((a, b) => a - b);
                return values.length ? values[Math.floor(values.length / 2)] : null;
            };
            profiles.push({
                profile: mobile ? 'mobile-4x-CPU-1.6Mbps-150ms' : 'desktop-unthrottled',
                url, runs,
                median: Object.fromEntries(['ttfb', 'fcp', 'lcp', 'cls', 'longTaskBlockingMs', 'domContentLoaded'].map(key => [key, median(key)])),
                samples
            });
        }
        console.log(JSON.stringify(profiles, null, 2));
    } finally {
        await browser.close();
    }
}

main().catch(error => {
    console.error('Performance audit failed:', error.message);
    process.exitCode = 1;
});
