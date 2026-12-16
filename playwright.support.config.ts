import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'support-sprite-studio.spec.ts',
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: 'http://127.0.0.1:4180',
    acceptDownloads: true,
    trace: 'retain-on-failure',
    ...(process.env.TBOT_TEST_BROWSER_CHANNEL
      ? { channel: process.env.TBOT_TEST_BROWSER_CHANNEL }
      : {}),
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4180',
    url: 'http://127.0.0.1:4180/support',
    reuseExistingServer: false,
    timeout: 45000,
  },
});
