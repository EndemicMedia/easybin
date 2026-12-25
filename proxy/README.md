# Scan quota proxy

The app calls Relay directly without a key. Relay's own limits are per project
(set in the Relay console), not per user. This Cloudflare Worker adds a free
daily limit per user, enforced on the server.

Deploy (needs the Cloudflare account and a Relay key, so only the owner can):

1. `cd proxy && npx wrangler deploy`
2. `npx wrangler secret put RELAY_API_KEY` and paste a Relay key limited to
   the scan project. The key stays in Cloudflare.
3. Set `SCAN_ENDPOINT` in `src/js/config.js` to the Worker URL, add that URL to
   `connect-src` in `tools/server.js` and `security-headers.conf`, and publish.
4. In the Relay console remove `https://endemicmedia.github.io` from the
   "Browser app, no key" project. Otherwise the limit can be bypassed by
   calling Relay directly.

Limits are `FREE_SCANS_PER_DAY` and `TOTAL_SCANS_PER_DAY` in `wrangler.toml`
(UTC days). Paid top-ups are not built: they need accounts and a payment
provider.
