/*
 * Service worker: keeps the app shell, so it opens offline. It took the place of the worker of
 * the old app at the same address (tag old-app, commit cba7170), whose caches it removes.
 *
 * Saved files come first, so the app opens at once however bad the connection is. A release
 * is taken whole: a new worker stores every file in a cache of its own, checks that together
 * they are the release named below, and takes over. A page stays with the release it started
 * with, also for the files it loads later: its cache notes the page and is kept while it is open.
 */
const PREFIX = 'easybin-app-';
const OLD_PREFIX = 'easybin-'; // the old app: easybin-static-v2.0 and others
// A hash of all files below, written by tools/stamp-sw.js. Run it after every change to one of them.
const VERSION = 'shell-eabc7c99ff19';
const CACHE = PREFIX + VERSION;

// Every file the page needs, relative to this one. tests/install.spec.js checks index.html against it.
const FILES = [
    './',
    'index.html',
    'manifest.json',
    'install.js',
    'shared/boot.css',
    'shared/lazy.js',
    'main.js',
    'lib/preact-htm.js',
    'src/js/config.js',
    'src/js/daily-limit.js',
    'src/js/impact.js',
    'src/js/upgrade.js',
    'i18n/i18n.js',
    'i18n/da.json',
    'i18n/de.json',
    'i18n/en.json',
    'i18n/es.json',
    'i18n/fr.json',
    'i18n/it.json',
    'i18n/nb.json',
    'i18n/nl.json',
    'i18n/pl.json',
    'i18n/pt.json',
    'i18n/sv.json',
    'i18n/tr.json',
    'i18n/uk.json',
    'core/packs.js',
    'data/countries.json',
    'data/countries/at.json',
    'data/countries/au.json',
    'data/countries/be.json',
    'data/countries/br.json',
    'data/countries/ch.json',
    'data/countries/co.json',
    'data/countries/de.json',
    'data/countries/dk.json',
    'data/countries/es.json',
    'data/countries/fi.json',
    'data/countries/fr.json',
    'data/countries/gb-eng.json',
    'data/countries/ie.json',
    'data/countries/it.json',
    'data/countries/kr.json',
    'data/countries/nl.json',
    'data/countries/no.json',
    'data/countries/pt.json',
    'data/countries/se.json',
    'data/countries/sg.json',
    'data/countries/us.json',
    'data/phrases/da.json',
    'data/phrases/de.json',
    'data/phrases/en.json',
    'data/phrases/es.json',
    'data/phrases/fr.json',
    'data/phrases/it.json',
    'data/phrases/nb.json',
    'data/phrases/nl.json',
    'data/phrases/pl.json',
    'data/phrases/pt.json',
    'data/phrases/sv.json',
    'data/phrases/tr.json',
    'data/phrases/uk.json',
    'core/prompt.js',
    'core/parse.js',
    'core/scan.js',
    'core/geo.js',
    'shared/store.js',
    'shared/mode.js',
    'core/history.js',
    'core/figures.js',
    'shared/share.js',
    'shared/pieces.js',
    'search/items.js',
    'search/search.js',
    'search/names/da.json',
    'search/names/es.json',
    'search/names/fr.json',
    'search/names/nb.json',
    'search/names/nl.json',
    'search/names/pl.json',
    'search/names/sv.json',
    'search/names/tr.json',
    'search/names/uk.json',
    'phone/search.js',
    'modules/voice.js',
    'modules/collection-reminders.js',
    'phone/reminders.js',
    'modules/country-from-timezone.js',
    'phone/app.js',
    'phone/mybins.js',
    'phone/style.css',
    'phone/desk.css',
    'station/quick.js',
    'station/presence.js',
    'station/app.js',
    'station/style.css',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon-maskable-512.png',
    'icons/apple-touch-icon.png'
];
const SHELL = FILES.map(path => new URL(path, self.location).href);
const HOME = new URL('./', self.location).href;
// Where this app was published as a preview. next/index.html does the same without a worker.
const PREVIEW = ['next/', 'next/index.html'].map(path => new URL(path, self.location).href);

const hex = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');

async function install() {
    const files = await Promise.all(SHELL.map(async (url, i) => {
        // 'reload' skips the HTTP cache, so a new worker never stores stale files.
        const response = await fetch(new Request(url, { cache: 'reload' }));
        if (!response.ok) throw new Error(`Could not read ${url}: HTTP ${response.status}`);
        return { path: FILES[i], url, headers: new Headers(response.headers), bytes: await response.arrayBuffer() };
    }));
    // The same sum as in tools/stamp-sw.js. A server in the middle of a release, or a stale
    // copy on the way, gives another one: then nothing is kept and the browser tries again.
    const sums = await Promise.all(files.map(async file => `${file.path} ${await hex(file.bytes)}\n`));
    const found = `shell-${(await hex(new TextEncoder().encode(sums.join('')))).slice(0, 12)}`;
    if (found !== VERSION) throw new Error(`The server holds ${found}, not ${VERSION}`);
    const cache = await caches.open(CACHE);
    await Promise.all(files.map(({ url, headers, bytes }) => {
        headers.delete('Content-Encoding'); // the bytes are already unpacked
        headers.delete('Content-Length');
        // A new Response also forgets a redirect, which a navigation would refuse.
        return cache.put(url, new Response(bytes, { headers }));
    }));
}

// Takes over at once. Open pages do not notice: each one keeps its own release (below).
self.addEventListener('install', event => {
    event.waitUntil(install());
    self.skipWaiting();
});

// "This page started with this release" is an entry in the release's cache, dated.
const MARK = new URL('~page/', self.location).href;
const GRACE_MS = 60000; // a page that is still loading may not be listed as open yet

const releases = async () => (await caches.keys()).filter(name => name.startsWith(PREFIX));
const openPages = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });
// A failed note (full storage) must not stop the page from loading.
const pin = id => (id ? caches.open(CACHE).then(cache => cache.put(MARK + id, new Response(String(Date.now())))).catch(() => {})
    : Promise.resolve());

async function releaseOf(id) {
    if (id) {
        for (const name of await releases()) {
            if (name !== CACHE && await (await caches.open(name)).match(MARK + id)) return name;
        }
    }
    return CACHE;
}

/** Forgets closed pages, and the releases that none is left of. */
async function tidy(starting) {
    // Each time, because the old worker may have been writing while this one took over.
    for (const name of await caches.keys()) {
        if (name.startsWith(OLD_PREFIX) && !name.startsWith(PREFIX)) await caches.delete(name);
    }
    // A newer worker may be filling its cache right now.
    if (self.registration.installing || self.registration.waiting) return;
    const open = new Set((await openPages()).map(page => MARK + page.id).concat(MARK + starting));
    for (const name of await releases()) {
        const cache = await caches.open(name);
        let used = name === CACHE;
        for (const { url } of await cache.keys()) {
            if (!url.startsWith(MARK)) continue;
            const mark = await cache.match(url);
            if (open.has(url) || (mark && Date.now() - Number(await mark.text()) < GRACE_MS)) used = true;
            else await cache.delete(url);
        }
        if (!used) await caches.delete(name);
    }
}

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        // Pages that loaded before there was a worker to note them.
        for (const page of await openPages()) {
            if (page.url.startsWith(self.registration.scope) && await releaseOf(page.id) === CACHE) await pin(page.id);
        }
        await self.clients.claim();
        await tidy();
    })());
});

// Cache first; the network only for a file that has gone missing. Anything that is not
// part of the shell, the AI requests included, is left to the browser and never stored.
self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    url.search = ''; // ?mode=station and ?setup=1 are the same page
    url.hash = '';
    const starting = request.mode === 'navigate';
    if (!SHELL.includes(url.href)) {
        if (!starting) return;
        // Old links and home-screen icons of the preview, also offline. The browser carries the #part over.
        if (PREVIEW.includes(url.href)) event.respondWith(Response.redirect(HOME + new URL(request.url).search));
        // Any other address, offline: the app itself is the offline page.
        else event.respondWith(fetch(request).catch(() => Response.redirect(HOME)));
        return;
    }

    event.respondWith((async () => {
        if (starting) await pin(event.resultingClientId);
        const cache = await caches.open(starting ? CACHE : await releaseOf(event.clientId));
        return await cache.match(url.href) || fetch(request);
    })());
    if (starting) event.waitUntil(tidy(event.resultingClientId));
});
