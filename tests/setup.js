// Use require instead of import for Jest compatibility
require('@testing-library/jest-dom');

// Load AI provider adapters so they attach to window (mirrors browser load order,
// where ai-provider-adapters.js runs before ai-vision-client.js)
require('../src/js/ai-provider-adapters');

// Polyfill AbortSignal.timeout for the jsdom test environment. The vision client
// uses it for per-request fetch timeouts; it exists in real browsers and Node 18+
// but jsdom's AbortSignal implementation does not expose it.
if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout !== 'function') {
  AbortSignal.timeout = (ms) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
    return controller.signal;
  };
}

// Mock Puter API
global.puter = {
  ai: {
    chat: jest.fn()
  },
  geo: {
    get: jest.fn()
  }
};

// Mock MediaDevices
if (global.navigator) Object.defineProperty(global.navigator, 'mediaDevices', {
  writable: true,
  value: {
    getUserMedia: jest.fn()
  }
});

// Mock localStorage with jest functions
const localStorageMock = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  clear: jest.fn(),
};

Object.defineProperty(global, 'localStorage', {
  value: localStorageMock,
  writable: true
});
