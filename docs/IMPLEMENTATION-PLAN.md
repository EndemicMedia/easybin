# EasyBin: implementation plan

## Goal

One product, two layouts, one core.

| | **Phone** (Viewfinder) | **Station** (kiosk or desktop at a recycling point) |
|---|---|---|
| User | One person, own device | Passers-by; an operator sets it up once |
| Start | Camera full screen, one shutter button | Idle screen with three-step instructions and live camera |
| Capture | Tap | Automatic when an item is held still; big button as backup |
| Answer | Sheet slides up: bin, one or two steps | Whole screen in the bin colour, very large bin name, arrow to the bin; resets after 8 s |
| Language | Settings, default from the device | Large language buttons always visible |
| Region and bins | Settings or location | Operator setup: region, which bins exist, their names, colours and left-to-right order |
| Personal data | History and impact on the device | No history; notice that the picture is sent to an AI service |
| Extras | Install, history, upgrade | Fullscreen, screen stays on, recovers by itself when offline |

The layout is chosen by `?mode=station` or `?mode=phone`; otherwise wide landscape screens are offered station mode in settings. It is never switched silently.

## Language and region

- Language: from the browser, changeable in settings (phone) or on screen (station). en, de, it, pt.
- Region: guessed from the browser locale; changeable in settings. "Use my location" asks for GPS only when tapped, and finds the country **on the device** from simplified borders, so coordinates are never sent anywhere.
- The IP lookup (ipapi.co) is removed: it sends the visitor's IP to a third party and is often rate-limited.

## AI contract (new)

Today the model picks the bin and writes a free-text material, and the app guesses from that text. New: the model only says **what the thing is**; fixed rules per region say **which bin**.

```json
{"items":[{"name":"Wine bottle","category":"glass","confidence":0.96,
           "contaminated":false,"deposit":false,"tip":"Remove the cap."}]}
```

`category` is one of: `paper`, `cardboard`, `glass`, `plastic`, `wrapper` (snack bags, foil, film), `metal`, `carton` (drink carton), `organic`, `battery`, `electronics`, `hazardous`, `textile`, `residual`, `unknown`. `name` and `tip` are written in the UI language. An empty hand, a face or a blurred picture is `unknown`.

Core interface (`next/core/`, plain scripts that also load in Node):

```
prompt.js    buildPrompt(language) -> string
parse.js     parseScan(text) -> {items:[{name,category,confidence,contaminated,deposit,tip}]}   // throws on bad input
packs.js     load(id), list(), CATEGORIES                              // rules from data/countries/<id>.json
             binFor(item, region) -> {id, name:{en,de,it,pt}, color, textColor, kind:'bin'|'drop', steps:{en,de,it,pt}[], note}
             binsFor(region) -> [bin]                                  // for station setup
scan.js      scan(dataUrl, {region, language, endpoint, model, fetchImpl}) -> {items:[item + {bin}]}
             // errors: ScanError code 'limit'|'busy'|'offline'|'failed'
geo.js       countryAt(lat, lon) -> 'us'|'de'|'it'|'br'|null
```

Rules follow official national guidance, with the source URL next to each region. Where towns differ, the answer says so.

## Stack

Preact + htm, vendored into `next/vendor/` (no build step, no CDN). The new app lives in `next/` and is published at `/easybin/next/`. The current app stays at `/easybin/` until the owner approves the swap. Both share the daily-scan counter.

## Quality gates

1. **Unit tests**: every category in every region maps to the expected bin; parser; request shape; error codes; location lookup.
2. **Gold set**: at least 60 openly licensed photos in `tests/gold/` with source, licence and expected category, checked by eye. `npm run eval` sends them through the real prompt and records each response.
   - Pass: right **bin** for at least 90% in every region, 100% for batteries (never a household bin), valid JSON for 100%, median answer under 10 s.
   - A run costs one Relay request per photo. The subscription allows about 500 per 5 hours for everything.
3. **Browser tests** with a fake camera and mocked AI, phone and station sizes, including auto-capture, reset, offline and limit.
4. **Visual check**: screenshots of every state, both layouts, light and dark, reviewed one by one.
5. **Accessibility**: contrast, 44 px targets, keyboard, dialogs close with Escape, no axe violations.

## Phases

| # | Work | Agent |
|---|---|---|
| 0 | Fix the live app: hidden start button on phones, footer and status overlap, dark mode, dead buttons, dialogs, limit message, German glass | Sonnet |
| 1 | Core: rules, prompt, parser, scan client, location | Sonnet |
| 1 | Gold photo set and labels | Haiku |
| 2 | Gold-set evaluation, prompt and rule tuning | Sonnet |
| 3 | Phone layout | Sonnet |
| 3 | Station layout, auto-capture, operator setup | Sonnet |
| 4 | Visual and accessibility review, fixes | Sonnet, Haiku |
| 5 | Preview at `/easybin/next/`; owner tries it on a phone and a monitor; then swap | |

## Open points

- **Station limit.** 50 scans a day per browser is too few for a busy station, and the shared Relay subscription (about 500 per 5 hours) is the real ceiling. A paid station plan needs the Whop check, which is not solved yet.
- **Real hardware.** Tests use a fake camera. Auto-capture thresholds need tuning on the actual station camera and lighting.
- **Privacy at a station.** People in front of the camera can be in the picture that is sent. The screen says so; the operator may need a sign, depending on local law.
