import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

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
      '/proxy/gdelt': {
        target: 'https://api.gdeltproject.org',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/gdelt/, ''),
      },
      '/proxy/polymarket-clob': {
        target: 'https://clob.polymarket.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/polymarket-clob/, ''),
      },
      '/proxy/polymarket': {
        target: 'https://gamma-api.polymarket.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/polymarket/, ''),
      },
      '/proxy/kalshi': {
        target: 'https://api.elections.kalshi.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/kalshi/, ''),
      },
      '/proxy/yahoo': {
        target: 'https://query1.finance.yahoo.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/yahoo/, ''),
      },
      '/proxy/stooq': {
        target: 'https://stooq.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/stooq/, ''),
      },
      '/proxy/manifold': {
        target: 'https://api.manifold.markets',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/proxy\/manifold/, ''),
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
    rollupOptions: {
      input: {
        main: here('./index.html'),
        embed: here('./embed.html'),
      },
    },
  },
});
