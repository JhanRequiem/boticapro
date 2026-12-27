import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*'],
    // En CI se lista cada prueba por su nombre, para ver qué regla se comprobó.
    reporters: process.env.GITHUB_ACTIONS ? ['verbose', 'github-actions'] : ['default'],
  },
});
