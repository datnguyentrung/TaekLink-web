import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'poomsae-tan1-probe.spec.ts',
  workers: 1,
  timeout: 180000,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4182 --strictPort',
    url: 'http://localhost:5173/support/poomsae',
    reuseExistingServer: true,
    timeout: 60000,
  },
});
