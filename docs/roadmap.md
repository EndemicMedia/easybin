# Roadmap

## Implementation and Validation Priorities

### Implemented in the current worktree
- [x] Shared scan prompt and image-data normalization helpers
- [x] OpenRouter free vision router instead of rotating hardcoded free model IDs
- [x] Pollinations catalog-based image-model selection, excluding paid-only and unhealthy entries
- [x] Cached catalog requests and session-level exclusion of retired Pollinations models
- [x] Atomic API-key saving and explicit browser-storage failure feedback
- [x] Deterministic browser tests for scan success and authentication failure
- [x] Shared production response parser with coverage gates; scan recovery,
  synthetic-key persistence/storage errors, and single-entry history regressions
- [x] Separate explicitly authorized live vision contract suite
- [x] Locally compiled utility CSS, HTTP compression, and repeatable lab performance audit
- [x] Cache the offline fallback and local utility CSS; exercise real worker/cache
  behavior with an explicit simulated network outage
- [x] Aligned setup, API, deployment, and API-tester documentation

These are implementation milestones, not deployment claims. Changes must be
committed, reconciled with the remote branch, and pushed before they are available
to other users.

### Remaining release requirements
- [ ] Server-side AI proxy, following Colorverse's credentials separation;
  validate image requests and enforce origin, access, and usage limits
- [ ] Authenticated vision tests using authorized keys; separately verify
  Pollinations account allowances and OpenRouter free-model quotas
- [ ] Verify current direct Gemini model availability and remove retired IDs
- [ ] Complete mobile/browser regression runs and eliminate remaining
  success-shaped skips/catches in tests
- [ ] Wire and test IndexedDB history storage; the pending history module is
  not currently loaded or used by the app
- [ ] Repair and verify offline navigation and pending-scan synchronization;
  online AI analysis is not available offline
- [ ] Align and harden production CSP/CORS before public server deployment
- [ ] Validate batch scanning, environmental statistics, and feedback end to
  end; existing UI modules do not establish production readiness
- [ ] Resolve project licensing before describing the project as MIT-licensed
- [ ] Integrate upstream changes, commit reviewed work, push, and validate the deployed site

### Colorverse parity scope

Catalog caching, alias resolution, non-paid-only filtering, and retired-model
memory are mirrored for Pollinations. EasyBin additionally requires image input
and fails closed when eligibility cannot be verified. Colorverse's proxy,
provider cooldowns, analytics, and catalog generation are not copied; only a
minimal vision-specific credentials proxy is planned.

## Future Feature Considerations

### 🎯 High-Value Features

#### Batch Scanning
- Multiple item detection in single image
- Side-by-side comparisons
- Bulk classification results
- Batch processing workflow

#### Smart Learning
- User feedback integration
- Personalized suggestions based on history
- Regional accuracy improvements
- Learn from user corrections

#### Enhanced Analytics
- Usage pattern tracking
- Environmental impact metrics dashboard
- Personal waste statistics
- CO2 savings calculator improvements

---

### 🌍 Expansion Features

#### More Countries
- Add Canada, UK, Australia
- Local municipality integration
- Custom sorting rules per region
- Support for local recycling programs

#### Advanced AI
- Improved contamination detection
- Material composition analysis
- Brand recognition for recycling codes
- Multi-item detection in single scan

---

### 🤝 Social & Community

#### Sharing Features
- Share scan results to social media
- Community guidelines and tips
- Educational content library
- User-generated recycling tips

#### Gamification Enhancements
- Scanning streaks tracking
- Environmental impact leaderboards
- Achievement system expansion
- Community challenges

---

### 🔧 Technical Enhancements

#### Performance Optimization
- Code splitting and lazy loading
- Image compression improvements
- Service Worker caching enhancements
- Bundle size reduction

#### Accessibility Improvements
- Voice commands for hands-free operation
- Enhanced screen reader support
- High contrast mode improvements
- Keyboard navigation enhancements

#### Developer Experience
- TypeScript migration
- Improved testing coverage
- Better error handling
- Enhanced documentation

---

### 🎨 UI/UX Improvements

#### Modern Interface
- Existing vanilla-JavaScript effects and Bento Grid layout need mobile and accessibility validation
- Framework migration remains optional (see [REDESIGN-GUIDE.md](./REDESIGN-GUIDE.md))
- Enhanced animations and transitions
- Improved mobile experience

#### User Onboarding
- Interactive tutorial
- First-time user guide
- Feature discovery prompts
- Contextual help system

---

## Implementation Priority

### High Priority (Next Quarter)
- [ ] Batch scanning capability
- [ ] Smart learning from user feedback
- [ ] Enhanced analytics dashboard
- [ ] Performance optimization

### Medium Priority (6-12 Months)
- [ ] Additional country support (Canada, UK, Australia)
- [ ] Advanced AI features
- [ ] Social sharing enhancements
- [ ] UI/UX modernization

### Low Priority (Future)
- [ ] Community features
- [ ] Voice commands
- [ ] AR overlay for bin identification
- [ ] Barcode scanning integration

---

## Success Metrics

### User Engagement
- Daily/Monthly active users
- Scan success rate (target: >95%)
- Feature adoption rates
- User feedback scores

### Technical Performance
- App load time (target: <3s on 3G)
- Camera initialization time
- AI response time
- Error rates (target: <1%)

### Business Metrics
- User retention (Day 1, 7, 30)
- PWA installation rate (target: >10%)
- Support requests (target: <5%)
- App store ratings (target: >4.5/5)

---

## Notes

- This roadmap is subject to change based on user feedback and priorities
- Features are listed in approximate order of importance
- Implementation timeline depends on resources and dependencies
- See [REDESIGN-GUIDE.md](./REDESIGN-GUIDE.md) for detailed UI redesign plans

---

**Last Updated:** November 1, 2026
**Status:** Active Planning Document