/*
 * Service worker of the new app (scope next/): keeps the app shell, so it opens offline.
 * The old app's ../sw.js deletes every cache starting with "easybin-" that is not its own,
 * so these caches must use another prefix.
 */
const PREFIX = 'eb-next-';
const CACHE = PREFIX + 'shell-v12';

// Every file the page needs, relative to this one. tests/next-install.spec.js checks index.html against it.
const SHELL = [
    './',
    'index.html',
    'manifest.json',
    'install.js',
    'main.js',
    'vendor/preact-htm.js',
    '../src/js/config.js',
    '../src/js/daily-limit.js',
    '../src/js/impact.js',
    '../src/js/upgrade.js',
    'i18n/i18n.js',
    'i18n/de.json',
    'i18n/en.json',
    'i18n/it.json',
    'i18n/pt.json',
    'core/packs.js',
    'data/countries.json',
    'data/countries/at.json',
    'data/countries/au.json',
    'data/countries/be.json',
    'data/countries/br.json',
    'data/countries/co.json',
    'data/countries/de.json',
    'data/countries/es.json',
    'data/countries/fr.json',
    'data/countries/gb-eng.json',
    'data/countries/it.json',
    'data/countries/nl.json',
    'data/countries/no.json',
    'data/countries/pt.json',
    'data/countries/se.json',
    'data/countries/sg.json',
    'data/countries/us.json',
    'data/phrases/de.json',
    'data/phrases/en.json',
    'data/phrases/it.json',
    'data/phrases/pt.json',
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
    'phone/search.js',
    'modules/voice.js',
    'modules/collection-reminders.js',
    'phone/reminders.js',
    'modules/country-from-timezone.js',
    'phone/app.js',
    'phone/mybins.js',
    'phone/style.css',
    'phone/desk.css',
    'station/presence.js',
    'station/app.js',
    'station/style.css',
    'icons/icon-192.png',
    'icons/icon-512.png',
    'icons/icon-maskable-512.png',
    'icons/apple-touch-icon.png'
].map(path => new URL(path, self.location).href);

self.addEventListener('install', event => {
    // 'reload' skips the HTTP cache, so a new worker never stores stale files.
    event.waitUntil(caches.open(CACHE)
        .then(cache => cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' })))));
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys()
        .then(names => Promise.all(names
            .filter(name => name.startsWith(PREFIX) && name !== CACHE)
            .map(name => caches.delete(name))))
        .then(() => self.clients.claim()));
});

// Network first; the cache answers only when the network does not. Anything that is not
// part of the shell, the AI requests included, is left to the browser and never stored.
self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    url.search = ''; // ?mode=station and ?setup=1 are the same page
    url.hash = '';
    if (!SHELL.includes(url.href)) return;

    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        try {
            // 'no-cache' revalidates, so a release is not half old for as long as the HTTP cache lasts.
            const response = await fetch(request, { cache: 'no-cache' });
            if (response.ok && !response.redirected) event.waitUntil(cache.put(url.href, response.clone()));
            return response;
        } catch (error) {
            const cached = await cache.match(url.href);
            if (cached) return cached;
            throw error;
        }
    })());
});
