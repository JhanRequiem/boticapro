import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Las pruebas usan el código fuente de dominio, sin tener que compilarlo antes.
  resolve: {
    alias: {
      '@boticapro/dominio': fileURLToPath(
        new URL('../../packages/dominio/src/index.ts', import.meta.url),
      ),
    },
  },
  test: { name: 'api', include: ['src/**/*.test.ts'] },
});
