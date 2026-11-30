import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

process.env.SEGREGATE_E2E_PASSWORD ??= randomBytes(24).toString('hex');

export default defineConfig({
  testDir: './tests/e2e',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4178',
    ...devices['Desktop Chrome'],
    browserName: process.env.PLAYWRIGHT_BROWSER === 'firefox' ? 'firefox' : 'chromium',
  },
  webServer: {
    command: 'bun tests/e2e/serve.ts',
    url: 'http://127.0.0.1:4178',
    reuseExistingServer: false,
  },
});
