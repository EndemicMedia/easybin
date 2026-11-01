# API Integration Guide

Complete guide for EasyBin's multi-provider vision API architecture with user API key configuration.

## Overview

EasyBin uses a multi-provider vision API system with fallback rotation. Users
configure the provider API keys needed for live image analysis.

The client can try two Pollinations models, four Google Gemini models, and the
OpenRouter free vision router. Live analysis requires valid credentials for the selected
provider; Google and OpenRouter models are added only when their keys are set.

---

## Provider Architecture

### Pollinations (API key required)

- `openai` and `gemini` are preferred aliases, not guaranteed model availability.
- Before scanning, the public catalog is cached for 30 minutes and aliases are
  resolved to canonical IDs. Only entries explicitly marked `paid_only: false`,
  accepting image input, producing text, and not marked unhealthy are eligible.
- If neither alias is eligible, up to two eligible catalog models are used.
- Catalog failure skips Pollinations with an explicit warning and tries the
  other configured providers. Paid-only candidates are never used as a
  catalog-failure fallback.
- Retired models (404/410 or model-unavailable 400/422 responses) are excluded
  for the client session. Authentication and quota errors do not retire models.

This mirrors Colorverse's catalog-aware selection, adapted for waste-image
analysis. Non-paid-only is an access classification, not zero pricing. Account
allowances and credits still determine whether a request incurs charges.

#### Google Gemini (4 models)
- `gemini-flash-lite-latest`
- `gemini-2.5-flash-lite`
- `gemini-flash-latest`
- `gemini-2.5-flash`

#### OpenRouter (free vision router)

`openrouter/free` selects a currently available free model that supports the
image input in the request. The router and its selected models are zero-priced,
but an OpenRouter API key and account-specific rate limits still apply.
See [OpenRouter's free router documentation](https://openrouter.ai/openrouter/free).

Free pricing does not imply keyless access. Pollinations model pricing,
free allowances, and paid-only restrictions must be checked separately in the
[live model catalog](https://gen.pollinations.ai/text/models).

---

## Getting API Keys

### Google Gemini
1. Visit [Google AI Studio](https://aistudio.google.com/app/apikey)
2. Create a new API key
3. Format: `AIzaSy...`

### Pollinations
1. Visit [Pollinations](https://enter.pollinations.ai/)
2. Create an API key and configure any required account access or credits
3. Enter the key in the app's API Keys dialog

### OpenRouter
1. Visit [OpenRouter Keys](https://openrouter.ai/keys)
2. Create a new API key
3. Format: `sk-or-v1-...`

---

## Configuration

### For Users (Browser)

1. Click the 🔑 button in the navbar
2. Enter a Pollinations, Google Gemini, or OpenRouter API key
3. Click "Save Keys"
4. Keys are stored in browser localStorage and sent directly to the chosen provider
5. Google and OpenRouter models activate automatically when their keys are configured

### For Developers (Testing)

The developer vision API tester can load a project-root `.env` file. The
dedicated live contract tests instead use process-environment credentials and
require explicit authorization; see [testing requirements](./contributing.md#testing-requirements).
```bash
OPENROUTER_API_KEY=sk-or-v1-...
GOOGLE_GEMINI_API_KEY=AIzaSy...
POLLINATIONS_API_KEY=...
```

**Note:** `.env` is already in `.gitignore` - never commit API keys!

---

## Testing Vision APIs

Use the consolidated testing utility:

```bash
# List available models
npm run vision:list:openrouter
npm run vision:list:gemini

# Test specific model
npm run vision:test:gemini models/gemini-flash-lite-latest
npm run vision:test:openrouter openrouter/free

# Speed comparison
npm run vision:speed:gemini
```

See [VISION-API-TESTER.md](./VISION-API-TESTER.md) for detailed documentation.

---

## Architecture

### Core Components

Both the Puter and multi-provider scan paths use `src/js/ai-response-parser.js`.
Invalid bins, missing names, and out-of-range/non-finite confidence values are
rejected before rendering or history persistence. Successful scans are saved
once; changing language or region only re-renders the existing result.

**`api-key-manager.js`**
- Manages API keys in browser localStorage
- Methods: `getKey()`, `setKey()`, `removeKey()`, `clearAll()`
- The browser sends keys directly to the selected provider API

**`ai-provider-adapters.js`**
- `PollinationsAdapter` - Pollinations OpenAI-compatible API
- `OpenRouterAdapter` - OpenAI-compatible format
- `GeminiAdapter` - Google Gemini format
- All extend `BaseAdapter`

**`ai-vision-client.js`**
- `MultiProviderVisionClient` - Main orchestrator
- Dynamic provider configuration based on API keys
- Automatic fallback rotation
- Health tracking and provider fallback on request failures

**`app.js`**
- API keys modal UI integration
- Event handlers for save/clear
- Client reinitialization on key changes

---

## Provider Priority

Providers are tried in this order:

1. Eligible Pollinations `openai`
2. Eligible Pollinations `gemini`, or eligible discovered replacements when neither alias qualifies
3. Google Gemini models in the order listed above (when a Google key is configured)
4. OpenRouter `openrouter/free` (when an OpenRouter key is configured)

---

## Security

- API keys are stored in browser localStorage and sent directly to their provider
- localStorage is not encrypted; keys are accessible to scripts running on this origin
- ✅ Password-masked input fields
- ✅ User can clear keys anytime
- `.env` is used by local developer tools; never commit API keys

Keys are visible in browser DevTools and should not be entered on shared or
untrusted devices.

Unlike Colorverse's active Worker-proxy path, EasyBin still calls providers
directly from the browser. A server-side proxy with secret bindings, validated
vision payloads, access controls, and usage limits remains planned. Do not copy
Colorverse's content API URL or deploy shared credentials to the frontend.

---

## Troubleshooting

### HTTP 401, 402, or 403
- Check that the selected provider key is valid and saved
- For Pollinations, confirm the account has the access/credits required by its current plan
- These authorization or payment errors are not retried; the client moves to the next provider

### "Rate limit exceeded"
- Provider rate limit reached; system will try the next provider
- Consider upgrading API plan or using multiple keys

### "API key required but not configured"
- Provider requires authentication
- Add API key in settings modal

### Slow responses
- Check network connection
- Some models are slower than others
- Transient failures are retried up to two times before trying the next provider

---

## Performance Tips

1. Configure more than one provider for fallback
2. Monitor provider usage and rate limits in provider dashboards
3. Test model availability before production use

---

## Related Documentation

- [VISION-API-TESTER.md](./VISION-API-TESTER.md) - Testing utility guide
- [POLLINATIONS-NEWAPIDOCS.md](./POLLINATIONS-NEWAPIDOCS.md) - Current Pollinations API details

---

## Region Detection

The app uses Puter geolocation if a `puter.geo` global is available, then
falls back to `ipapi.co` and the browser locale.

---

## Browser APIs Used

### Web Share API
- **Implementation:** Used for sharing results with others
- **Functionality:**
  - Checks for `navigator.share` support
  - Creates share data object with title, text, and URL
  - Provides clipboard fallback when Web Share API is not supported
- **Fallback:** Uses Clipboard API or document.execCommand for copying text

### Web Storage API
- **Usage:**
  - `localStorage` for persistent scan history storage
  - Key: `easybin_api_keys` for API key storage
  - Stores scan results with item data, images, timestamps, language, and region
- **Image Handling:** Images are resized and compressed before storage
- **Storage Management:** Implements progressive cleanup when quota is exceeded

### getUserMedia API
- **Purpose:** Camera access for capturing images
- **Configuration:**
  - Uses environment-facing camera
  - Ideal resolution: 1280x720
  - Facing mode: environment
- **Error Handling:**
  - Permission denied: Shows help screen with retry option
  - Camera not found: Displays appropriate error message
  - Not supported: Shows fallback message

### Service Worker API
- **Implementation:** `sw.js` handles PWA functionality
- **Features:**
  - Caching strategy with static, dynamic, and image caches
  - Offline support with fallback to `offline.html`
  - Background sync for failed AI requests
  - Push notification support
- **Cache Management:**
  - Static assets cached during installation
  - Dynamic content cached on demand
  - Old caches cleaned during activation

### Navigator API
- **Geolocation:**
  - Primary: Puter Geo API (`puter.geo.get()`) when available
  - Secondary: ipapi.co service
  - Final fallback: Browser locale
  - Detects country code for region-specific sorting rules
- **Network Status:**
  - Monitors online/offline events
  - Updates UI status indicator
  - Tracks offline usage in analytics

### Clipboard API
- **Purpose:** Fallback for sharing functionality
- **Implementation:**
  - Uses `navigator.clipboard.writeText()` when available
  - Falls back to `document.execCommand('copy')` for older browsers
  - Creates temporary textarea for copying when needed
- **User Feedback:** Shows temporary "Shared!" message after successful copy

---

## Support

For issues or questions:
1. Check browser console for errors
2. Test with `vision-api-tester.js`
3. Verify API keys are valid
4. Check provider status pages
