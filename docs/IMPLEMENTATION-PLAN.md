# EasyBin: where the new app stands

State of 1 January 2027, after the last check. The new app is in `next/` and published as a preview at
<https://endemicmedia.github.io/easybin/next/>. The old app at `/easybin/` is unchanged and stays until the owner decides.

## What it is

One app, three layouts, one core. Static files, no build step, no CDN (Preact and htm are in `next/vendor/`).

- **Phone and desktop:** one picture, one answer. Search by name works without AI and offline.
- **Station:** a screen at a recycling point, set up once by an operator. It takes the picture by itself when an item is held still.
- The layout comes from `?mode=phone|desktop|station`, a saved choice or the device. It never changes silently.

**The AI only says what a thing is; fixed rules per country say which bin.** It answers with
`{"items":[{name, category, kind, confidence, contaminated, deposit, why}]}`. The 14 categories are in `next/core/packs.js`.
`kind` is `drink-bottle`, `cleaner`, `aerosol` or empty: cleaner bottles and spray cans count as hazardous waste until somebody says they are empty.
Rules and their sources are in `next/data/countries/`, the format in `tools/validate-packs.js`.

## Done

- 21 countries. A dangerous thing never gets a household bin unless an official source says so; where no source was found, the answer is "Ask locally".
- 13 languages for interface, rules and search.
- "My bins": own rules per town. Batteries, electronics and hazardous waste cannot be moved.
- With several things in one picture the dangerous one comes first on every screen.
- History (each answer keeps its country), correction, deposit, sharing, collection reminders, reading aloud, installing.
- Station: PIN, sends only the part inside the corner marks, buttons for common things without AI, setup link for more screens.
- Opens from the saved copy in about 0.1 s, also offline or with 3 s delay per request. Content-Security-Policy in the page.
- Automatic accessibility checks (axe), keyboard tests, 200% and 400% zoom, forced colours, reduced motion.
- No CO2 figure in the new app: there is no official source per item.
- Barcode: measured and **not built** (92.6% right, 95% was needed), see `research/barcode-go-no-go.md`.
- All 17 bugs of the big test round are fixed, except B12 (below).

## Recognition

Final prompt, `deepseek-v4.1-flash`, two runs on the same 59 photos, 118 requests, no errors.

| | Gold set, 33 photos (prompt was tuned on it) | Held-out set, 26 photos (never tuned on) |
|---|---|---|
| Right category | 31 and 32 | 24 and 25 |
| Right bin, worst to best country | 30 to 33, and 32 to 33 | 25 to 26, both runs |
| Dangerous thing in a household bin without a question | 0 and 0 | 0 and 0 |
| Median time | 4.8 s and 4.5 s | 4.9 s and 5.0 s |

- 7 gold photos were left out to stay within 120 requests. 18 held-out photos (TACO) were left out because they are not in the repository.
  An earlier single run with all of them: 42 of 44.
- One battery was called a fuse in both runs: it is sent to the electronics collection, not to a household bin.
- **Small numbers.** 0 of 21 dangerous photos per run is not proof of 0%. There are no photos of medicines, vapes, syringes or gas cartridges, and
  none of the gold photos for food, clothes or "nothing to see" is in the repository.

## Open

- **Empty cleaner bottles and spray cans.** After "Yes, it is empty" the app names the packaging or recycling bin. The pages quoted in
  `research/safety-notes.md` do not fully agree: France wants empty chemical containers at the collection point, Belgium keeps those with a hazard
  symbol out of the PMD bag, the US EPA warns about empty ones. Only Switzerland, Denmark, Ireland and Norway have their own rule, and only for
  spray cans. Needs a rule per country with a source.
- **B12:** hazardous waste is "Ask locally" in Belgium, Brazil, England and Singapore. No national source was found.
- Other "Ask locally" gaps: organic (Australia, Belgium, Spain, Portugal, Singapore), textiles (Belgium, Colombia, Spain, England), wrappers (England, Norway, Portugal).
- Routes without a source: US wrapper; Brazil carton, textile, wrapper. The app says so in the answer.
- Scotland, Wales and Northern Ireland have no rules of their own; the app says so and asks. People in other countries without rules see the US rules, also with a notice.
- The app finds the country by position only where it has borders (US, DE, IT, BR) or the time zone agrees. A phone still set to another time zone must choose by hand.
- Portuguese is Brazilian, also in Portugal.
- 50 scans a day per browser is little for a busy station, and all users share one Relay subscription (about 500 requests per 5 hours).

## Not verified

- **Real devices:** everything ran in Chromium with a fake camera. No real phone, no Safari or Firefox, no real station camera or light; the automatic picture may need tuning.
- **People with disabilities:** no test with a screen reader or its users.
- **Languages:** all except English are machine translations, reviewed by AI only. This includes the safety texts.
- **Country rules:** read and checked by AI against the pages named, never by a waste authority.
- **Safety notes of the search:** some rest on a source from one country only (`research/safety-notes.md`).

## For the owner

1. Try the preview on a real iPhone and a real Android phone, and the station on its real camera.
2. Have a native speaker read each language, safety texts first, and one screen-reader user try the app.
3. Decide when the preview replaces the old app.
4. The AI service can be used by anyone with a script; only Relay or `proxy/` can stop that. A paid plan for stations needs it too.
5. Choose a licence: the repository has no LICENSE file. 26 test photos stay under CC BY-SA 3.0.
6. At a station people can be in the picture that is sent. Check whether local law asks for a sign.

## Tests

`npm test` (rules, parser, words), `npx playwright test` (browser, mocked AI), `npm run eval` (real photos, one request each),
`node tools/validate-packs.js`, `node next/i18n/check.js`, `node tools/check-translations.js`.
After a change under `next/` or `src/js/` run `node tools/stamp-sw.js`, or users keep the old files.
