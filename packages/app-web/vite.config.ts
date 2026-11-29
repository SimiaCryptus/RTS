import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: '127.0.0.1',
    headers: ISOLATION_HEADERS,
    fs: {
      allow: ['../..'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:4173',
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 5173,
    headers: ISOLATION_HEADERS,
  },
  optimizeDeps: {
    exclude: ['webr', '@duckdb/duckdb-wasm'],
  },
  build: {
    target: 'es2022',
  },
});
