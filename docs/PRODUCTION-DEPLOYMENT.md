# Production Deployment

## Deployment model

EasyBin is a browser-based PWA. The browser sends image-analysis requests
directly to the selected AI provider. The included Express server serves static
files for local development:

```bash
npm install
npm run build:css
npm start
```

By default, the app is available at `http://localhost:5050`. Set `PORT` to
change the local server port. For production, host the application over HTTPS;
camera access and service-worker features require a secure context.

Ship the generated `src/css/utilities.css`; the main and offline pages no longer
compile Tailwind in the browser. The Express server negotiates compression for
static HTML, CSS, and JavaScript. Configure gzip/Brotli on the production static
host too; local Express measurements do not establish deployed-host performance.

The development server in `tools/server.js` currently enables wildcard CORS
and uses a relaxed content security policy for local development. Review and
restrict both policies before exposing that server to the public internet.

## AI provider configuration

Configure a valid Pollinations, Google Gemini, or OpenRouter key through the
app's API Keys dialog. Provider access, model availability, billing, and rate
limits are controlled by each provider and can change. Check current provider
documentation and account dashboards before launch.

Keys are stored in browser localStorage and are not encrypted. They are
available to scripts running on the app's origin and are sent from the browser
to the chosen provider. For deployments where provider credentials must remain
private, use a backend proxy with suitable authentication and rate limiting.

The client retries transient server, network, and timeout failures up to two
times for each provider, then tries the next configured provider. Client
errors (HTTP 400-499) are not retried for the same provider. See the
[API Integration Guide](./API-INTEGRATION.md) for provider order and behavior.

Pollinations candidates are checked against its public catalog before use.
Only healthy, image-capable text models explicitly marked non-paid-only are
eligible. This does not guarantee zero cost: account allowances still apply.
When catalog validation fails, Pollinations is skipped rather than using
unverified candidates.

A server-side vision proxy is planned in the [roadmap](./roadmap.md), but is
not implemented or deployed. Do not reuse Colorverse's deployed proxy or
secret credentials for this app.

## Privacy and storage

Images are sent to the selected AI provider for analysis. Scan history can
retain compressed images in browser storage. Explain this behavior to users
and review local retention requirements for your deployment.

Serve only the origins and external resources the app needs. The CSP and
security headers are configured in `tools/server.js` and
`security-headers.conf`; keep them aligned with the provider endpoints,
scripts, fonts, and styles that are actually used.

## Validation checklist

- [ ] Run `npm test`.
- [ ] Run the browser tests with `npm run test:e2e`.
- [ ] Test live analysis with a valid provider key.
- [ ] Verify API-key validation, clearing, and fallback behavior.
- [ ] Test camera access on HTTPS and the intended mobile browsers.
- [ ] Confirm service-worker caching and offline behavior.
- [ ] Review CORS, CSP, and security headers for the production origin.
- [ ] Confirm image transmission and local history behavior meet your privacy requirements.
- [ ] Monitor provider usage, API errors, and response times after launch.

## Troubleshooting

- **401, 402, or 403:** verify the provider key, account access, and any
  required credits. These errors are not retried for the same provider.
- **429:** check the provider's current rate limits; the client moves to the
  next configured provider.
- **Other 4xx responses:** check request formatting and model availability.
- **5xx, network errors, or timeouts:** check provider status and connectivity;
  the client retries before moving to the next provider.
- **Camera unavailable:** confirm HTTPS, browser permission, and device
  camera availability.

## References

- [API Integration Guide](./API-INTEGRATION.md)
- [Current Pollinations API reference](./POLLINATIONS-NEWAPIDOCS.md)
- [Vision API Tester](./VISION-API-TESTER.md)
