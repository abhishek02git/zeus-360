import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  server: { port: 5360, proxy: { '/api': 'http://localhost:4360' } },
  build: { chunkSizeWarningLimit: 1500 },
});
