const appConfig = require('../../src/js/config');

describe('App configuration', () => {
    test('includes the shared configuration in the service-worker cache', () => {
        const source = require('fs').readFileSync(require('path').join(__dirname, '../../sw.js'), 'utf8');
        expect(source).toContain("'src/js/config.js'");
    });

    test('exports the shared waste analysis prompt', () => {
        expect(appConfig.AI_VISION_PROMPT).toContain('"items"');
        expect(appConfig.AI_VISION_PROMPT).toContain('primaryBin');
    });

    test('loads configuration before the application script', () => {
        const html = require('fs').readFileSync(require('path').join(__dirname, '../../index.html'), 'utf8');

        expect(html).toContain('src/js/config.js');
        expect(html.indexOf('src/js/config.js')).toBeLessThan(html.indexOf('"main.js"'));
    });
});
