import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

export default tseslint.config(
  { ignores: ['**/out/**', '**/dist/**', '**/node_modules/**', '**/release/**', '**/*.cjs'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    // Only the classic hooks rules. The React Compiler rules added to `recommended` in v6/v7
    // (set-state-in-effect, refs, purity, immutability) flag existing patterns and are not enabled yet.
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // Interface text must go through t(). Learning content (IPA, practice sentences, dictionary
    // entries) and brand names are not UI text: wrap them in an expression ({'ə'}) or use a
    // per-line `eslint-disable-next-line no-restricted-syntax -- <reason>`.
    files: ['apps/desktop/src/renderer/src/**/*.tsx'],
    // The dev galleries show English-only text from packages/i18n/gallery and are not shipped.
    ignores: [
      '**/*.test.tsx',
      'apps/desktop/src/renderer/src/components/screens/**',
      'apps/desktop/src/renderer/src/routes/screens-*.tsx',
      'apps/desktop/src/renderer/src/routes/design-system.tsx',
      'apps/desktop/src/renderer/src/routes/dev-ping.tsx',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXText[value=/\\p{L}{2,}/u]',
          message: 'Hard-coded UI text: use t() so it can be translated.',
        },
        {
          selector:
            'JSXAttribute[name.name=/^(aria-label|aria-description|aria-placeholder|title|placeholder|alt)$/] > Literal[value=/\\p{L}{2,}/u]',
          message: 'Hard-coded UI text in an attribute: use t() so it can be translated.',
        },
      ],
    },
  },
)
