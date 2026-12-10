import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Fejlesztéskor (npm run dev) az API-t a helyi Központ-szerver adja (8080-as port).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8080',
      '/textures': 'http://localhost:8080',
    },
  },
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 900,
  },
});
