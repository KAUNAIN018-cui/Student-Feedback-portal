const js = require('@eslint/js');

const nodeGlobals = Object.fromEntries(
  ['require', 'module', 'exports', '__dirname', 'process', 'console', 'Buffer', 'setTimeout', 'clearTimeout', 'URL', 'fetch'].map((g) => [g, 'readonly']),
);

module.exports = [
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2023, sourceType: 'commonjs', globals: nodeGlobals },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^(req|res|next)$' }] },
  },
];
