import { datasetVaultPlugin } from './dataset-vault.vite.ts'
import { gpuPoseBatchPlugin } from './gpu-pose-batch.vite.ts'
import { motionLab } from './motion.vite.ts'
import { poomsaeTemplatesPlugin } from './poomsae-templates.vite.ts'
import { PRIVACY_POLICY_PUBLISHED } from './src/features/legal/privacy.config.ts'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  define: {
    // Dev server and explicit preview builds (VITE_PRIVACY_PREVIEW=true) show the draft.
    __PRIVACY_VISIBLE__: JSON.stringify(
      PRIVACY_POLICY_PUBLISHED || command === 'serve' || process.env.VITE_PRIVACY_PREVIEW === 'true',
    ),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: ['.trycloudflare.com'],
  },
  preview: {
    proxy: {
      '/api': {
        target: process.env.VITE_PROXY_API_TARGET || 'http://127.0.0.1:18085',
        changeOrigin: true,
        headers: { Origin: 'http://127.0.0.1:5173' },
      },
    },
  },
  plugins: [react(), motionLab(), poomsaeTemplatesPlugin(), datasetVaultPlugin(), gpuPoseBatchPlugin()],
}))
