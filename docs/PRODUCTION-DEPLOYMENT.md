# Publishing, upgrades and going back

GitHub Pages publishes the root of `main` at <https://endemicmedia.github.io/easybin/>. **A push to `main` is a release.**

## Before a push

1. `npm run stamp` writes a hash of all app files into `sw.js`. Without it users keep the old files.
2. `npm test` and `npm run test:e2e`.

## How a release reaches people

The service worker (`sw.js`) shows its saved files first, so the app opens at once and offline. The first start after a
release still shows the old files while the new ones arrive; the next start is new. An open page keeps its own files.

## The change from the old app (1 January 2027)

| Who comes | What happens |
|---|---|
| Had the old app in the browser | `sw.js` has the same address, so it replaces the old worker and deletes its caches (`easybin-static-…`, `easybin-dynamic-…`). The new app shows at the first or the second visit. Chromium may keep the old worker for about 30 seconds more; the new app works meanwhile. |
| Had installed the old app | The manifest keeps the identity (`/easybin/`) and the start address. The icon stays and opens the new app. |
| Had scans in the old app | The history is copied; totals, today's count and a bought key are used as they are. The choice of dark mode is not. |
| Used the preview at `/easybin/next/` | `next/sw.js` replaces its worker, deletes its files and sends the page to `/easybin/` with its query. Settings, history and station setup stay. |
| Had installed the preview | The icon still works, but shows the browser's address bar, because the app is outside the address it was installed for. Install it again from `/easybin/`. |

`tests/upgrade.spec.js` goes through these in Chromium with the real old files, except the two installed cases:
there it only compares the identity. **Keep `next/`**: browsers can come back after months.

## Going back to the old app

The last commit with the old app is `cba7170c86a491377478229a66b002ac65db2784` (tag `old-app`, if it has been pushed).

```bash
git checkout -b back-to-old-app main
git rm -rq . && git checkout cba7170c86a491377478229a66b002ac65db2784 -- .
git commit -m "revert: back to the old app"
```

Then merge and push it to `main`. The old worker deletes the caches of the new app; this is tested too. Scans made in
the new app stay in the browser but the old app does not show them.

## Security headers

GitHub Pages sends none, so `index.html` carries the Content-Security-Policy. `security-headers.conf` is for an nginx
server of your own and `tools/server.js` uses the same policy locally; a test compares them.

## Privacy

Pictures go to the AI service only for a scan. History and settings stay in the browser. At a station, people can be in
the picture that is sent: check whether local law asks for a sign.
