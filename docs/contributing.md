# Contribution Guidelines

## Code Style Guidelines
- **JavaScript**: Follow standard ES6+ syntax with consistent indentation and naming conventions
- **HTML**: Use semantic HTML5 elements with proper nesting and accessibility attributes
- **CSS**: Leverage Tailwind CSS utility classes with consistent spacing and responsive design patterns
- **File Structure**: Maintain logical organization with related functionality grouped together

## Branching Strategy
- Use feature branches for new functionality: `feature/description`
- Use bugfix branches for fixes: `bugfix/description`
- Use release branches for version preparation: `release/vX.X.X`
- Main branch should always be stable and production-ready

## Pull Request Process
1. Fork the repository
2. Create a feature branch from main
3. Implement your changes with comprehensive testing
4. Push your branch to your fork
5. Open a pull request with detailed description of changes
6. Address any feedback from code review
7. Merge after approval

## Testing Requirements
- All new features must include corresponding tests
- Tests should cover both success and error conditions
- Test suite must pass before pull request approval
- Update existing tests when modifying functionality
- Include test coverage for edge cases

### Deterministic validation

```bash
npm run build:css
npm run test:coverage -- --runInBand
npm run test:e2e:all
```

Playwright starts the local Express server automatically. Default browser tests
run on desktop and mobile Chromium with fake cameras and synthetic API keys.
They do not load `.env`. Mobile Chromium emulation is not Safari coverage.
`npm run test:all` combines unit and browser tests, without live generation.

Parser tests import the production parser. Per-module coverage gates protect
the parser, AI client, key manager, and static server. Whole-source coverage
still includes untested UI modules; a passing gate is not full feature coverage.
Do not catch assertion failures or return early to report a successful test.
Declare genuinely unsupported scenarios with explicit skips.

The offline regression installs a real service worker and uses real Cache
Storage. It explicitly injects worker fetch failure because Chromium's
context-level offline emulation does not reliably block service-worker fetches.
It checks cached, styled shell reload and the uncached-navigation fallback.
It does not establish working offline AI or pending-scan synchronization.

### Opt-in live vision contracts

Provide authorized keys through your shell or CI secret injection, not source
files or chat. Then run:

```bash
# Requires OPENROUTER_API_KEY in the process environment
EASYBIN_LIVE_PROVIDERS=openrouter npm run test:ai

# Requires POLLINATIONS_API_KEY in the process environment
EASYBIN_LIVE_PROVIDERS=pollinations npm run test:ai
```

Without a provider selector, both providers are required. The dedicated live
configuration does not load `.env`, start a browser/server, retry requests, or
record credential-bearing traces. Each selected provider makes at most one
inference request using a fixture and the production prompt/client/parser.
Missing credentials, failed catalog discovery, auth/quota failures, and invalid
output fail an enabled run. Unselected providers are explicitly skipped.

OpenRouter uses `openrouter/free`. Pollinations uses a catalog-eligible,
non-paid-only image model, which **does not guarantee zero cost**; verify account
allowances before enabling it. These tests check response contracts, not a
classification-accuracy benchmark or browser CORS compatibility.

Legacy mixed credential/browser specs are excluded from default discovery:
`api-keys-e2e.spec.js` and `ai-integration.spec.js`. Use the new key-settings and
live-contract suites instead.

### Performance checks

Start `npm start` in another terminal, then run `npm run test:performance`.
Defaults are three fresh contexts per profile with the browser cache disabled.
Mobile uses 4x CPU throttling, 1.6 Mbps download, and 150 ms network latency.
Set `PERFORMANCE_URL` for an authorized deployed target or `PERFORMANCE_RUNS`
(1–10) to change the sample count.

The JSON output contains medians and individual samples, including failed
requests and resource timings. Cross-origin transfer sizes may be unavailable
without Timing-Allow-Origin. Long-task blocking is observed over the load plus
five seconds; it is **not** Lighthouse TBT. Synthetic LCP/CLS measurements and a
small sample do not establish field Core Web Vitals or INP. Compare runs under
the same conditions, without concurrent browser/test workloads.

## Documentation Standards
- Update relevant documentation when adding new features
- Document public APIs and configuration options
- Maintain consistency in terminology and formatting
- Include examples for complex functionality
- Keep documentation up-to-date with code changes

## Issue Reporting
- Search existing issues before creating a new one
- Provide detailed reproduction steps
- Include browser and OS information
- Add relevant screenshots or error messages
- Use appropriate labels for issue categorization

## Feature Requests
- Submit feature requests as issues with detailed description
- Explain the use case and benefits
- Include potential implementation approaches
- Be open to discussion and feedback
- Consider submitting a pull request for implementation

## Community Guidelines
- Be respectful and professional in all communications
- Provide constructive feedback
- Help answer questions from other community members
- Follow the code of conduct
- Contribute to a positive and inclusive environment