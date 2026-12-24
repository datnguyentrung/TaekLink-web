import { defineConfig } from '@playwright/test';

// MOTION_BASE_URL reuses a server that is already running.
const baseURL = process.env.MOTION_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'motion-lab.spec.ts',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: baseURL ?? 'http://127.0.0.1:4181',
    channel: process.env.TBOT_TEST_BROWSER_CHANNEL ?? 'chrome',
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    trace: 'retain-on-failure',
  },
  webServer: baseURL
    ? undefined
    : {
        command: 'npm run dev -- --host 127.0.0.1 --port 4181',
        url: 'http://127.0.0.1:4181/support',
        reuseExistingServer: false,
        timeout: 60000,
      },
});
