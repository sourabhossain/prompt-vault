import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

// Flat config (ESLint 9). Syntactic rules only (non-type-checked) so lint stays fast
// and does not fight @types/chrome's many `any`-typed API surfaces. Type safety is
// enforced separately by `tsc --noEmit` (strict).
export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**', 'scripts/**', 'build/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.webextensions,
        ...globals.serviceworker,
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  // Type-checked rules, scoped to src/shared/ — the pure, framework-agnostic logic. The
  // two chrome-API-heavy files (storage.ts, messages.ts) are excluded because @types/chrome's
  // `any`-typed surfaces make type-checked linting noisy without added safety.
  {
    files: ['src/shared/**/*.ts'],
    ignores: ['src/shared/storage.ts', 'src/shared/messages.ts'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  prettier,
);
