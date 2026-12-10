import { defineConfig } from '@playwright/test';
import path from 'node:path';

const backend = path.resolve('../ai-receptionist-be-py');
export default defineConfig({
  testDir: './tests/e2e', workers: 1,
  use: { baseURL: 'http://127.0.0.1:4179', trace: 'retain-on-failure',
    ...(process.env.TBOT_TEST_BROWSER_CHANNEL ? { channel: process.env.TBOT_TEST_BROWSER_CHANNEL } : {}) },
  webServer: [
    { command: 'npm run dev -- --host 127.0.0.1 --port 4179 --bypass-lock', url: 'http://127.0.0.1:4179/tests/hybrid-a2ui.html',
      env: { VITE_AGENT_API_URL: 'http://127.0.0.1:18765' }, reuseExistingServer: false },
    { command: `"${process.env.TBOT_TEST_PYTHON || 'python'}" tests/hybrid_ui_server.py`, cwd: backend,
      url: 'http://127.0.0.1:18765/test/stats', reuseExistingServer: false,
      env: { PYTHONPATH: [backend, path.join(backend, '.venv/a2ui-test-deps'), path.join(backend, '.venv/lead-test-deps')].join(path.delimiter) },
      timeout: 60000 },
  ],
});
