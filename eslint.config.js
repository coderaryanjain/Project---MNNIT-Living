import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['client/dist/', '.data/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    ...reactHooks.configs.flat.recommended,
    files: ['client/src/**/*.{js,jsx}'],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
];
