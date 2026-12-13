import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'game.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4180',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4180 --bypass-lock',
    url: 'http://127.0.0.1:4180/game',
    reuseExistingServer: true,
    timeout: 60000,
  },
});
