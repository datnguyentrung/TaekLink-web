import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'game-interaction.spec.ts',
  outputDir: '../../test-results/game-interaction',
  workers: 1,
  timeout: 60000,
  webServer: process.env.GAME_TEST_URL ? undefined : {
    command: 'npm run dev -- --host 127.0.0.1 --port 4181 --bypass-lock',
    url: 'http://127.0.0.1:4181',
    reuseExistingServer: true,
  },
  use: { baseURL: process.env.GAME_TEST_URL ?? 'http://127.0.0.1:4181', channel: 'chrome', headless: true, trace: 'retain-on-failure' },
});
