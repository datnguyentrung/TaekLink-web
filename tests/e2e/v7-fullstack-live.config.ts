import { defineConfig } from '@playwright/test';
import gameConfig from '../../playwright.game.config';

export default defineConfig({
  ...gameConfig,
  testDir: '.',
  testMatch: 'v7-fullstack-live.spec.ts',
  outputDir: '../../test-results/v7-fullstack-live',
  webServer: process.env.GAME_TEST_URL
    ? undefined
    : {
        cwd: process.cwd(),
        command: 'npm run preview -- --host 127.0.0.1 --port 4192 --strictPort',
        url: 'http://127.0.0.1:4192/game',
      },
  use: {
    ...gameConfig.use,
    baseURL: process.env.GAME_TEST_URL ?? 'http://127.0.0.1:4192',
    channel: 'chrome',
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
      ],
    },
  },
});
