import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'poomsae-model-scoring.spec.ts',
  workers: 1,
  timeout: 300000,
  use: { baseURL: 'http://127.0.0.1:4182', trace: 'retain-on-failure' },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4182 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:4182/support',
    reuseExistingServer: false,
    timeout: 45000,
  },
});
