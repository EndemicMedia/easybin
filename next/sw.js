/*
 * The preview of the app had a worker here that shows its saved files first, so browsers that
 * know it would never see that next/ has moved. This one takes its place, removes its files,
 * sends its open pages to the app and goes away. Keep it: a browser can come back after months.
 */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        for (const name of await caches.keys()) if (name.startsWith('eb-next-')) await caches.delete(name);
        await self.clients.claim(); // only a page of its own can be sent elsewhere
        await self.registration.unregister();
        for (const page of await self.clients.matchAll({ type: 'window' })) {
            const { search, hash } = new URL(page.url);
            page.navigate(new URL(`../${search}${hash}`, self.location).href).catch(() => {});
        }
    })());
});
