const CACHE_NAME = 'easybin-v2.0.0';
const STATIC_CACHE = 'easybin-static-v2.0';
const DYNAMIC_CACHE = 'easybin-dynamic-v2.0';
const IMAGE_CACHE = 'easybin-images-v1';

// Relative to this file, so the app also works under a sub-path such as /easybin/.
const STATIC_ASSETS = [
  './',
  'index.html',
  'offline.html',
  'src/css/styles.css',
  'src/css/utilities.css',
  'src/js/app.js',
  'src/js/config.js',
  'src/js/translations.js',
  'src/js/binStyles.js',
  'src/js/dialogs.js',
  'src/js/analytics.js',
  'src/js/error-monitor.js',
  'src/js/security.js',
  'src/js/modern-features.js',
  'src/js/bento-integration.js',
  'src/js/relay-client.js',
  'src/js/ai-response-parser.js',
  'src/js/impact.js',
  'src/js/daily-limit.js',
  'src/js/upgrade.js',
  'src/js/image-compression.js',
  'manifest.json'
];

// Install event - cache static assets
self.addEventListener('install', event => {
  console.log('Service Worker installing...');
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then(cache => {
        console.log('Caching static assets');
        return cache.addAll(STATIC_ASSETS);
      })
  );
  self.skipWaiting();
});

// Activate event - clean up old caches
self.addEventListener('activate', event => {
  console.log('Service Worker activating...');
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames
          .filter(cacheName => cacheName.startsWith('easybin-') &&
            ![STATIC_CACHE, DYNAMIC_CACHE, IMAGE_CACHE].includes(cacheName))
          .map(cacheName => caches.delete(cacheName))
      );
    })
  );
  self.clients.claim();
});

// Fetch event - serve from cache with network fallback
self.addEventListener('fetch', event => {
  // Skip non-GET requests
  if (event.request.method !== 'GET') return;

  // Skip chrome-extension and browser-specific requests
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  // Network first, so a new release reaches users at once; cache for offline use.
  event.respondWith(
    fetch(event.request)
      .then(fetchResponse => {
        if (fetchResponse && fetchResponse.status === 200 && fetchResponse.type === 'basic') {
          const responseClone = fetchResponse.clone();
          event.waitUntil(caches.open(DYNAMIC_CACHE)
            .then(cache => cache.put(event.request, responseClone)));
        }
        return fetchResponse;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('offline.html');
        }
        return new Response('Offline - content not available', {
          status: 503,
          statusText: 'Service Unavailable'
        });
      })
  );
});

// Push notification support
self.addEventListener('push', event => {
  if (event.data) {
    const data = event.data.json();
    const options = {
      body: data.body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      vibrate: [100, 50, 100],
      data: data.data,
      actions: [
        {
          action: 'view',
          title: 'View',
          icon: 'icons/icon-192.png'
        },
        {
          action: 'close',
          title: 'Close'
        }
      ]
    };

    event.waitUntil(
      self.registration.showNotification(data.title, options)
    );
  }
});

// Handle notification clicks
self.addEventListener('notificationclick', event => {
  event.notification.close();

  if (event.action === 'view') {
    event.waitUntil(
      clients.openWindow('./')
    );
  }
});
