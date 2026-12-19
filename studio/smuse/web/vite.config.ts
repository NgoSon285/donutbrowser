import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const API = 'http://127.0.0.1:7788';

export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: {
    port: 5173,
    // dev: UI on :5173, API/files proxied to the Node server on :7788
    proxy: { '/api': { target: API, changeOrigin: false }, '/files': API },
  },
  build: { outDir: 'dist', emptyOutDir: true },
});
