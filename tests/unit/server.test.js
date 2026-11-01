/** @jest-environment node */
const http = require('http');
const zlib = require('zlib');
const app = require('../../tools/server');

describe('Local static server', () => {
    let server;
    let port;
    beforeAll(async () => {
        server = app.listen(0);
        await new Promise(resolve => server.once('listening', resolve));
        port = server.address().port;
    });
    afterAll(() => new Promise(resolve => server.close(resolve)));

    function request(path, headers = {}, method = 'GET') {
        return new Promise((resolve, reject) => {
            const req = http.request({ hostname: '127.0.0.1', port, path, headers, method }, res => {
                const chunks = [];
                res.on('data', chunk => chunks.push(chunk));
                res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
                res.on('error', reject);
            });
            req.on('error', reject);
            req.end();
        });
    }

    test('compresses application JavaScript without changing content', async () => {
        const plain = await request('/src/js/app.js');
        const compressed = await request('/src/js/app.js', { 'Accept-Encoding': 'gzip' });
        expect(compressed.status).toBe(200);
        expect(compressed.headers['content-encoding']).toBe('gzip');
        expect(compressed.headers.vary).toContain('Accept-Encoding');
        expect(compressed.headers['content-type']).toContain('javascript');
        expect(zlib.gunzipSync(compressed.body)).toEqual(plain.body);
        expect(compressed.body.length).toBeLessThan(plain.body.length * 0.4);
    });

    test('serves the manifest as JSON', async () => {
        const response = await request('/manifest.json');
        expect(response.status).toBe(200);
        expect(response.headers['content-type']).toContain('application/json');
        expect(JSON.parse(response.body).name).toBe('EasyBin');
    });

    test('supports CORS preflight', async () => {
        const response = await request('/', {}, 'OPTIONS');
        expect(response.status).toBe(200);
        expect(response.headers['access-control-allow-methods']).toContain('GET');
    });

    test('serves SPA navigation with security headers', async () => {
        const response = await request('/scan/history');
        expect(response.status).toBe(200);
        expect(response.body.toString()).toContain('EasyBin');
        expect(response.headers['x-content-type-options']).toBe('nosniff');
        expect(response.headers['content-security-policy']).toContain("worker-src 'self'");
        expect(response.headers['content-security-policy']).not.toContain('cdn.tailwindcss.com');
    });
});
