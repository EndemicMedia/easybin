// playwright.config.js
const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  testIgnore: ['**/api-keys-e2e.spec.js', '**/ai-integration.spec.js', '**/live-api.spec.js'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // Cap local workers so the single static dev server isn't overwhelmed by the
  // full parallel suite (which caused page.goto load timeouts).
  workers: process.env.CI ? 1 : 2,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:5050',
    trace: 'retain-on-failure',
  },

  projects: [
    // Desktop Chromium — primary test target (has fake camera, permission grants,
    // and all browser features the app relies on).
    {
      name: 'chromium',
      use: { 
        ...devices['Desktop Chrome'],
        permissions: ['camera'],
        launchOptions: {
          // Provide a fake camera + auto-accept the permission prompt so the
          // camera-dependent flows can run in headless CI.
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream'
          ]
        }
      },
    },

    // Mobile Chromium — same engine, validates responsive layout / touch viewports.
    {
      name: 'mobile-chrome',
      use: { 
        ...devices['Pixel 5'],
        permissions: ['camera'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream'
          ]
        }
      },
    },
  ],

  webServer: {
    command: 'node tools/server.js',
    port: 5050,
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
  },
});
