# EasyBin: which bin does it go in?

Point the camera at an item and EasyBin says which bin it goes in, by the rules of your country.
Live at <https://endemicmedia.github.io/easybin/>.

- **One app, three layouts:** phone, desktop, and a station (a screen at a recycling point that answers by itself).
- **The AI only says what a thing is; fixed rules per country say which bin.** 21 countries, with their sources.
- **13 languages.** All except English are machine translations that no native speaker has checked yet.
- **Search by name** works without AI and offline. So do the rules, the history and "My bins".
- **No account and no key.** 50 scans a day per browser.
- Static files: no build step, no CDN.

What is done, measured, open and not verified: [docs/IMPLEMENTATION-PLAN.md](docs/IMPLEMENTATION-PLAN.md).

## Addresses

- `/easybin/` chooses the layout by the device; `?mode=phone`, `?mode=desktop` and `?mode=station` name one.
- `/easybin/?mode=station&setup=1` is the operator's screen of a station.
- `/easybin/next/`, the address of the preview, leads to `/easybin/` and keeps the query.

## Files

| Folder | What is in it |
|---|---|
| `index.html`, `main.js`, `install.js`, `sw.js`, `manifest.json` | start, installing, offline use |
| `core/` | prompt, answer, rules, history |
| `data/` | rules per country and their wording |
| `phone/`, `station/` | the layouts (`phone/` also makes the desktop) |
| `search/`, `modules/`, `shared/`, `i18n/`, `lib/` | search by name, extras, common parts, interface words, Preact and htm |
| `src/js/` | settings, daily limit, totals, subscription key |
| `next/` | leads the old preview address here. Keep it. |
| `proxy/` | optional quota server, not deployed |
| `tests/`, `tools/`, `docs/` | not part of the app |

Do not add a top-level folder named `vendor`: GitHub Pages does not publish it.

## Development

```bash
npm install
npm start          # http://localhost:5050
npm test           # rules, parser, words
npm run test:e2e   # browser, mocked AI; needs a full clone (it reads the old app from the history)
npm run stamp      # after every change to a file of the app, or users keep the old files
```

From `localhost` the AI service refuses scans; it knows the published address only. `npm run test:ai` and
`npm run eval` send real photos and spend quota. More in [docs/contributing.md](docs/contributing.md).

No licence file is included in this repository yet. Recognition by DeepSeek V4.1 Flash through Relay.
