import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // Underscore-prefixed names are intentionally unused (callback signatures, destructuring).
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // react-hook-form watch() and @tanstack/react-virtual are known-incompatible with the
      // React Compiler; it just skips memoizing those components. Not actionable.
      'react-hooks/incompatible-library': 'off',
    },
  },
  {
    // shadcn/ui primitives export variant helpers next to components, and context modules
    // export their hook + constants alongside the provider. Fast-refresh granularity is fine here.
    files: ['src/components/ui/**', 'src/contexts/**'],
    rules: { 'react-refresh/only-export-components': 'off' },
  },
])
