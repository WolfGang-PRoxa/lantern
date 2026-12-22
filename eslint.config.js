import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['node_modules/', 'dist/', 'out/', 'release/', 'books/', '**/.wrangler/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  // Serveur, application de bureau, scripts : Node
  { languageOptions: { globals: globals.node } },
  // Interface : navigateur
  {
    files: ['src/client/**', 'public/**'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
  // Tests de mise en page : une partie du code s'exécute dans la fenêtre.
  {
    files: ['test-ui/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  // Fichiers CommonJS (application de bureau Electron)
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs' },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
