import { defineConfig } from '@playwright/test';
import gameConfig from '../../playwright.game.config';

export default defineConfig({
  ...gameConfig,
  testDir: '.',
  testMatch: 'game-wallet.spec.ts',
  outputDir: '../../test-results/game-wallet',
  webServer: process.env.GAME_TEST_URL ? undefined : gameConfig.webServer,
  use: { ...gameConfig.use, baseURL: process.env.GAME_TEST_URL ?? 'http://127.0.0.1:4180' },
});
