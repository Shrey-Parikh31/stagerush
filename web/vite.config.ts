import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The Python server hands out the built files, so there is one site on one address.
export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === 'build' ? '/static/' : '/',
  build: { outDir: '../services/api/src/stagerush/static', emptyOutDir: true },
  server: { port: 5173, proxy: { '/api': 'http://127.0.0.1:8000' } },
}));
