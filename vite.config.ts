import { motionLab } from './motion.vite.ts'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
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
  plugins: [react(), motionLab()],
})
