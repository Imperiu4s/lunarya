import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// A weboldal statikus: a hírek, a szerverállapot és a bolt kínálata a Központ API-jából jön
// (VITE_KOZPONT_URL, lásd .env.example). Fejlesztéskor: npm run dev → http://localhost:5174
export default defineConfig({
  plugins: [react()],
  server: { port: 5174 },
  preview: { port: 5174 },
  build: { outDir: 'dist' },
});
