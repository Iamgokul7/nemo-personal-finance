const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    files: ['backend/**/*.mjs'],
    languageOptions: { ecmaVersion: 'latest' },
  },
]);
