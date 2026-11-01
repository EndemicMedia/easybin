# EasyBin Documentation

Complete documentation for the EasyBin smart waste sorting application.

---

## 📚 Quick Links

### Core Documentation
- **[API Integration Guide](./API-INTEGRATION.md)** - Multi-provider vision API setup and browser APIs
- **[Production Deployment](./PRODUCTION-DEPLOYMENT.md)** - Deployment guide and best practices
- **[Contributing Guidelines](./contributing.md)** - How to contribute to the project
- **[Style Guide](./style-guide.md)** - Code style and conventions

### API References
- **[Pollinations API](./POLLINATIONS-NEWAPIDOCS.md)** - Current Pollinations API reference
- **[Vision API Tester](./VISION-API-TESTER.md)** - Testing utility documentation

### Future Planning
- **[Roadmap](./roadmap.md)** - Future features and enhancements
- **[Redesign Guide](./REDESIGN-GUIDE.md)** - Future UI redesign reference (MagicUI)

---

## 🚀 Getting Started

### For Users
1. Open the app in your browser
2. Click 🔑 to configure API keys (optional)
3. Start scanning items for waste sorting

### For Developers

#### Setup
```bash
# Clone and install
git clone <repository-url>
cd easybin
npm install
```

#### Configure API keys

The app stores user-provided provider keys in browser localStorage. A project
root `.env` file is only used by the developer API tester:
```bash
OPENROUTER_API_KEY=sk-or-v1-...
GOOGLE_GEMINI_API_KEY=AIzaSy...
POLLINATIONS_API_KEY=...
```

#### Run Development Server
```bash
npm start
# Open http://localhost:5050
```

#### Run Tests
```bash
# Unit tests
npm test

# E2E tests
npm run test:e2e

# All deterministic unit/browser tests (no live generation)
npm run test:all
```

---

## 🏗️ Architecture

### Vision API System
- **Up to 2 eligible Pollinations vision models** (catalog-checked, non-paid-only; API key required)
- **4 Google Gemini models** (with API key)
- **OpenRouter free vision router** (with API key)
- Automatic fallback rotation
- User-configurable API keys
- Pollinations catalog caching and retired-model exclusion
- Direct browser requests today; a server-side credentials proxy is still planned

### Key Files
- `src/js/api-key-manager.js` - Browser localStorage key management
- `src/js/ai-provider-adapters.js` - Provider adapters
- `src/js/ai-vision-client.js` - Multi-provider orchestration
- `tools/vision-api-tester.js` - Testing utility

### Project Structure
```
easybin/
├── index.html              # Main entry point
├── manifest.json           # PWA manifest
├── sw.js                   # Service worker
├── src/
│   ├── js/                 # Application JavaScript
│   └── css/                # Application styles
├── tools/                  # Development utilities
├── docs/                   # Documentation
└── tests/                  # Test files
```

---

## 🧪 Testing

### Quick Commands
```bash
# Unit tests
npm test

# E2E tests (starts the dev server automatically)
npm run test:e2e

# Opt-in live contract test (requires authorized process-environment key)
EASYBIN_LIVE_PROVIDERS=openrouter npm run test:ai

# Lab performance audit (start npm start first)
npm run test:performance

# Vision API testing
npm run vision:list:gemini
npm run vision:speed:gemini
```

See [VISION-API-TESTER.md](./VISION-API-TESTER.md) for the API tester commands.
See [testing requirements](./contributing.md#testing-requirements) for coverage
gates, live-test cost controls, and performance measurement limitations.

---

## 📖 Documentation Structure

The links above list the current guides. `POLLINATIONS-APIDOCS.md` is an older
reference; use `POLLINATIONS-NEWAPIDOCS.md` for current endpoint and
authentication details. Historical documents are kept under `archive/`.

---

## 🤝 Contributing

1. Follow existing code style (see [style-guide.md](./style-guide.md))
2. Add tests for new features
3. Update documentation
4. Test with multiple providers
5. Check browser console for errors

See [contributing.md](./contributing.md) for detailed guidelines.

---

---

No license file is currently included in this repository.
