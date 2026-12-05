// @ts-check
const { defineConfig, devices } = require('@playwright/test');

const PORT = process.env.PORT || 3000;
const baseURL = process.env.E2E_BASE_URL || `http://localhost:${PORT}`;

module.exports = defineConfig({
  testDir: '.',
  fullyParallel: false, // specs share one database
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // E2E_CHANNEL=chrome runs the installed Chrome instead of Playwright's downloaded Chromium.
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel: process.env.E2E_CHANNEL } },
    { name: 'mobile', use: { ...devices['Pixel 5'], channel: process.env.E2E_CHANNEL } },
  ],
  // Starts the real app unless E2E_BASE_URL points at an already running one.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: 'node --env-file-if-exists=.env e2e/start-server.js',
        cwd: '..',
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
