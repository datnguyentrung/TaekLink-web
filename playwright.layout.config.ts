import { defineConfig } from '@playwright/test';

/** Set LAYOUT_BASE_URL to reuse a dev server that is already running. */
const external = process.env.LAYOUT_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['mobile-layout.spec.ts', 'probe.spec.ts'],
  fullyParallel: true,
  workers: 4,
  timeout: 45000,
  reporter: 'line',
  use: { baseURL: external ?? 'http://127.0.0.1:4180' },
  webServer: external
    ? undefined
    : {
        command: 'npm run dev -- --host 127.0.0.1 --port 4180 --strictPort',
        url: 'http://127.0.0.1:4180/support',
        reuseExistingServer: true,
        timeout: 60000,
      },
});
