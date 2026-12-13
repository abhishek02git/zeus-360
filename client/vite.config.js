import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  // Relative asset URLs so the build works at / and under a sub-path; the server adds <base href> to index.html.
  base: './',
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: 5360, proxy: { '/api': 'http://localhost:4360' } },
  build: { chunkSizeWarningLimit: 1500 },
});
