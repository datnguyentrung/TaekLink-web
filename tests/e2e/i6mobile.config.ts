import { defineConfig } from '@playwright/test';
import gameConfig from '../../playwright.game.config';

export default defineConfig({
  ...gameConfig,
  testDir: '.',
  testMatch: 'i6.spec.ts',
  outputDir: '../../test-results/i6-test',
  webServer: process.env.GAME_TEST_URL ? undefined : gameConfig.webServer,
  use: { ...gameConfig.use, baseURL: process.env.GAME_TEST_URL ?? 'http://127.0.0.1:4180', channel:'chrome',launchOptions:{args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']} },
});

