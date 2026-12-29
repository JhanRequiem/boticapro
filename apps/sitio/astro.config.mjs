import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import process from 'node:process';

export default defineConfig({
  site: process.env.SITIO_URL ?? 'https://boticapro.com',
  // La hoja para imprimir es la entrega del formulario: no se busca ni se anuncia.
  integrations: [sitemap({ filter: (pagina) => !pagina.endsWith('/hoja/') })],
  server: { port: 4321 },
  devToolbar: { enabled: false },
  vite: {
    // Los formularios van a la API de la consola por el mismo origen (doc 11 §6).
    server: {
      strictPort: true,
      proxy: {
        '/api': {
          target: process.env.API_CONSOLA_URL ?? 'http://localhost:3001',
          rewrite: (ruta) => ruta.replace(/^\/api/, ''),
        },
      },
    },
  },
});
