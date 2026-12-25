# Scan quota proxy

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
   `connect-src` in `tools/server.js` and `security-headers.conf`, and publish.
4. In the Relay console remove `https://endemicmedia.github.io` from the
   "Browser app, no key" project. Otherwise the limit can be bypassed by
   calling Relay directly.

Limits are in `wrangler.toml` (UTC days): `FREE_SCANS_PER_DAY` per user and
`TOTAL_SCANS_PER_DAY` for all free users together, as a guard for the shared
Relay quota. A "user" is an IP address, so people behind one connection share it.

## Subscriptions (Polar)

[Polar](https://polar.sh) sells the subscription as merchant of record (it
collects and pays VAT). No secret is needed.

1. Create a Polar organisation and finish its payout verification.
2. Create a monthly product with a "License Keys" benefit, then a checkout link.
3. Put the organisation id and benefit id in `wrangler.toml` and deploy again.
4. In `src/js/config.js` set `UPGRADE_URL` to the checkout link and `PORTAL_URL`
   to `https://polar.sh/<organisation>/portal`, then publish. The Upgrade button
   appears.

The buyer finds the key in the Polar portal and pastes it into the app. When the
subscription ends Polar revokes the key and the free limit applies again. To try
it without money, use a sandbox organisation and add
`POLAR_API = "https://sandbox-api.polar.sh"`.

A key is not tied to a device, so a shared key works for everyone who has it.
