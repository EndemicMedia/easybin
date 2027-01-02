# Scan quota proxy

**Not deployed or used, and not ready for the app as it is now:** it still asks with the prompt of the old app, whose
answers the app cannot read. Move it to `core/prompt.js` and `core/scan.js` first. The 50-a-day limit is counted in the app. This stays
only as an option if subscriptions need a server.

The app calls Relay directly without a key. Relay's own limits are per project
(set in the Relay console), not per user. This Cloudflare Worker adds the free
limit of 50 scans a day per user, enforced on the server, and lets subscribers
scan without a limit. Do not set 50 as the Relay project cap: everyone would
share it.

Deploy (needs the Cloudflare account and a Relay key, so only the owner can):

1. `cd proxy && npx wrangler deploy`
2. `npx wrangler secret put RELAY_API_KEY` and paste a Relay key limited to
   the scan project. The key stays in Cloudflare.
3. Set `SCAN_ENDPOINT` in `src/js/config.js` to the Worker URL, add that URL to
   `connect-src` in `index.html`, `tools/server.js` and `security-headers.conf`, and publish.
4. In the Relay console remove `https://endemicmedia.github.io` from the
   "Browser app, no key" project. Otherwise the limit can be bypassed by
   calling Relay directly.

Limits are in `wrangler.toml` (UTC days): `FREE_SCANS_PER_DAY` per user and
`TOTAL_SCANS_PER_DAY` for all free users together, as a guard for the shared
Relay quota. A "user" is an IP address, so people behind one connection share it.

## Subscriptions (Whop)

1. In Whop, create a product with a monthly price and add the **Software** app to
   it, so every buyer gets a license key.
2. Under Developer, create an Account API key with only `member:basic:read`, then
   `npx wrangler secret put WHOP_API_KEY`. It must never be in the app or the
   repository.
3. Put the product id (`prod_...`) in `wrangler.toml` and deploy again.
4. In `src/js/config.js` set `UPGRADE_URL` to the plan's checkout link
   (`https://whop.com/checkout/plan_...`), then publish. The Upgrade button
   appears.
5. In Whop's tax settings choose whether Whop collects **and remits** EU VAT;
   otherwise remitting it is your job.

The buyer finds the key in their Whop orders and pastes it into the app. A
cancelled subscription keeps working until the paid period ends. To try it
without money, use sandbox.whop.com and add
`WHOP_API = "https://sandbox-api.whop.com/api/v1"`.

A key is not tied to a device, so a shared key works for everyone who has it.
