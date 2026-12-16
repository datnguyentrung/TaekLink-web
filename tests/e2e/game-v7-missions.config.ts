import { defineConfig } from '@playwright/test';
import gameConfig from '../../playwright.game.config';

export default defineConfig({
  ...gameConfig,
  testDir: '.',
  testMatch: 'game-v7-missions.spec.ts',
  outputDir: '../../test-results/game-v7-missions',
  webServer: process.env.GAME_TEST_URL ? undefined : {
    command: 'npm run dev -- --mode test --host 127.0.0.1 --port 4186 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4186/game',
  },
  use: { ...gameConfig.use, baseURL: process.env.GAME_TEST_URL ?? 'http://127.0.0.1:4186', channel: 'chrome' },
});
