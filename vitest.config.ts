import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    globals: true,
    include: [
      'src/features/motion-core/**/*.test.ts',
      'src/features/motion-assessment/**/*.test.ts',
      'src/features/support/**/*.test.ts',
      'src/features/legal/**/*.test.ts',
      'src/features/game/**/*.test.ts',
      'src/features/users/**/*.test.ts',
    ],
    environment: 'node',
  },
});
