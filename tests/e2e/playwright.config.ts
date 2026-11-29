import { defineConfig } from '@playwright/test';

// ephemeral: PR image started by compose.ephemeral.yaml (WEB_URL).
// production: GET-only by convention, no secrets, never mutates data (PROD_URL).
export default defineConfig({
  testDir: './specs',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'ephemeral',
      use: { baseURL: process.env.WEB_URL ?? 'http://localhost:3000' },
    },
    {
      // API container (compose.ephemeral.yaml, 127.0.0.1:3002): request fixture, no browser.
      name: 'api',
      testDir: './api',
      use: { baseURL: process.env.API_URL ?? 'http://127.0.0.1:3002' },
    },
    {
      name: 'production',
      use: { baseURL: process.env.PROD_URL ?? 'https://eobryandev.synit.top' },
    },
  ],
});
