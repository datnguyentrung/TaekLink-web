import { defineConfig } from '@playwright/test';

const externalBaseURL = process.env.TBOT_GAME_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['game-v7.spec.ts', 'game-v7-missions.spec.ts', 'game-wallet.spec.ts', 'game-account-actions.spec.ts'],
  workers: 1,
  use: {
    baseURL: externalBaseURL ?? 'http://127.0.0.1:4180',
    trace: 'retain-on-failure',
    screenshot: 'on',
    ...(process.env.TBOT_TEST_BROWSER_CHANNEL ? { channel: process.env.TBOT_TEST_BROWSER_CHANNEL } : {}),
  },
  webServer: externalBaseURL ? undefined : {
    command: 'npm run dev -- --mode test --host 127.0.0.1 --port 4180 --bypass-lock',
    url: 'http://127.0.0.1:4180/game',
    reuseExistingServer: true,
    timeout: 60000,
  },
});
