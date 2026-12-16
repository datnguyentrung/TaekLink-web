import { defineConfig } from '@playwright/test';
import gameConfig from '../../playwright.game.config';

export default defineConfig({
  ...gameConfig,
  testDir: '.',
  testMatch: 'i6.spec.ts',
  outputDir: '../../test-results/i6-test',
  webServer: process.env.GAME_TEST_URL ? undefined : {cwd:process.cwd(),command:'npm run preview -- --outDir test-results/i6-dist --host 127.0.0.1 --port 4191 --strictPort',url:'http://127.0.0.1:4191/game'},
  use: { ...gameConfig.use, baseURL: process.env.GAME_TEST_URL ?? 'http://127.0.0.1:4191', channel:'chrome',launchOptions:{args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream=fps=5','--disable-background-timer-throttling','--disable-renderer-backgrounding']} },
});

