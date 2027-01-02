/** @jest-environment node */
const fs = require('fs');
const path = require('path');
const { stamp, filesOf, onDisk } = require('../../tools/stamp-sw.js');
const config = require('../../src/js/config.js');

const read = file => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const sw = read('sw.js');
const version = source => source.match(/shell-[0-9a-f]{12}/)[0];

test('the cache name is up to date (else run node tools/stamp-sw.js)', () => {
    expect(version(stamp(sw))).toBe(version(sw));
});

test('a change in any listed file gives another name', () => {
    for (const file of filesOf(sw)) {
        const changed = stamp(sw, name => (name === file ? Buffer.concat([onDisk(name), Buffer.from(' ')]) : onDisk(name)));
        expect([file, version(changed)]).not.toEqual([file, version(sw)]);
    }
});

test('GitHub Pages publishes every listed file', () => {
    // Jekyll leaves out /vendor, /node_modules and names that start with a dot, _ or #.
    for (const file of filesOf(sw)) expect(file).not.toMatch(/^(vendor|node_modules)\/|(^|\/)[._#](?!\/)/);
});

test('everything that is loaded later is in the offline list', () => {
    const later = [...`${read('main.js')}\n${read('shared/lazy.js')}`.matchAll(/'([\w./-]+\.js)'/g)].map(match => match[1]);
    expect(later).toEqual(expect.arrayContaining(['core/geo.js', 'phone/app.js', 'station/app.js', 'src/js/impact.js']));
    for (const file of later) expect(filesOf(sw)).toContain(file);
});

test('the security policy lets scans and the subscription check reach their service', () => {
    const policy = read('index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
    const connect = policy.split(';').map(part => part.trim().split(' ')).find(part => part[0] === 'connect-src');
    // src/js/upgrade.js asks for "license" beside the scan endpoint: one host serves both.
    // With a proxy in SCAN_ENDPOINT, its host has to be added to index.html.
    expect(connect).toContain(new URL(config.SCAN_ENDPOINT).origin);
});

test('the server examples send the policy of the page', () => {
    const parts = text => text.split(';').map(part => part.trim());
    const page = parts(read('index.html').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1]);
    const conf = parts(read('security-headers.conf').match(/Content-Security-Policy "([^"]+)"/)[1]);
    expect(conf).toEqual(expect.arrayContaining([...page, "frame-ancestors 'none'"]));
    const local = {};
    require('../../tools/server.js')._router.stack.map(layer => layer.handle).filter(handle => handle.toString().includes('POLICY'))
        .forEach(handle => handle({ path: '/' }, { setHeader: (name, value) => { local[name] = value; } }, () => {}));
    expect(parts(local['Content-Security-Policy'])).toEqual(conf);
});
