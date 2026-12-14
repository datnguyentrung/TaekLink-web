import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.', outputDir:'../../test-results/game-tutorial', testMatch: ['game-tutorial.spec.ts', 'game-account-actions.spec.ts', 'game-immersive-scroll.spec.ts'], workers: 1, timeout: 120000,
  webServer: process.env.GAME_TEST_URL ? undefined : { command: 'npm run dev -- --host 127.0.0.1 --port 4181 --bypass-lock', url: 'http://127.0.0.1:4181', reuseExistingServer: true },
  use: { baseURL: process.env.GAME_TEST_URL ?? 'http://127.0.0.1:4181', channel: 'chrome', headless: true, reducedMotion: 'reduce', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
});
