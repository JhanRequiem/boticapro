import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['**/dist/', '**/dist-types/', '**/.astro/', 'prototipo/', 'prototipo-sitio/']),
  js.configs.recommended,
  {
    files: ['herramientas/**/*.mjs'],
    languageOptions: { globals: { URL: 'readonly', console: 'readonly', fetch: 'readonly' } },
  },
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ['apps/{web,consola}/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
  },
]);
