# API integration

EasyBin sends one request per scan to Relay, an Anthropic-style API.

- `POST https://llm.endemicmedia.com/v1/messages`
- No key from the browser. Relay has a "Browser app, no key" project for
  `https://endemicmedia.github.io`. Never put a Relay key in this repository.
- Model `deepseek-v4.1-flash`, `thinking` disabled, `max_tokens` 1500. `model: "auto"` does not accept images.
- Image: one JPEG, 768px on the long side.
- Answer: JSON text `{"items":[...]}`, parsed by `core/parse.js`; the prompt is `core/prompt.js`.
- Errors: 429 `daily_cap_exceeded` or `rate_limited`; 502/503 are retried once.

Code: `core/scan.js`, settings in `src/js/config.js`. `src/js/relay-client.js` and `AI_VISION_PROMPT` are only for
`proxy/`, which still speaks the format of the old app.

## Model choice (tested 2026-12-25)

| Model | Waste JSON | Time | Note |
| --- | --- | --- | --- |
| `deepseek-v4.1-flash` | 12/12 clean JSON, bins correct (a parchment-like sheet went to general waste) | 3-14 s | chosen |
| `glm-5.3-flash` | often fenced or cut off; saw a bottle in a fully blurred image | 9-14 s | rejected |
| `glm-5.3` | no image input | | |

## Limits

The model runs on a subscription with about 500 requests per 5 hours, shared by
every Relay user. Set a daily cap and requests-per-minute limit on the project
in the Relay console.
