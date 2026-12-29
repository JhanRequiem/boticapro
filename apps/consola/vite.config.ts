import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    // Su propia API, aparte de la de las boticas (doc 08).
    proxy: {
      '/api': {
        target: process.env.API_CONSOLA_URL ?? 'http://localhost:3001',
        rewrite: (ruta) => ruta.replace(/^\/api/, ''),
      },
    },
  },
  test: { name: 'consola', environment: 'jsdom', include: ['src/**/*.test.tsx'] },
});
