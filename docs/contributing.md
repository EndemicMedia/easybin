# Contribution Guidelines

## Code
- Plain scripts and CSS, no build step and no CDN. Keep files small and comments about the why.
- The AI only names things; which bin is a rule in `data/countries/`, with its source (format: `tools/validate-packs.js`).
- Every word on the screen is in `i18n/` in all languages.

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

### Without the AI

```bash
npm test
npm run test:e2e
node tools/validate-packs.js && node i18n/check.js && node tools/check-translations.js
node tools/stamp-sw.js --check
```

Playwright starts the local server itself and runs desktop and mobile Chromium with a fake camera and a mocked AI. That is
not Safari, Firefox or a real phone. `tests/upgrade.spec.js` reads the old app from the git history and needs a full clone.
Do not catch failed assertions or return early; skip what really cannot run, and say so.

### With the AI (spends quota)

`npm run test:ai` sends two photos, `npm run eval` the gold set (`tests/gold/README.md`).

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