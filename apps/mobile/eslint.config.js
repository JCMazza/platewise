const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

/**
 * Enforced: the UI kit imports nothing from the app, and features do not import routes or
 * navigation. `src/services` also holds the composition root, which wires the draft store.
 */
const forbid = (files, group, message) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns: [{ group, message }] }] },
});

module.exports = defineConfig([
  expoConfig,
  { ignores: ['.expo/**', 'dist/**', 'android/**', 'ios/**'] },
  forbid(['src/ui/**'], ['@/features/*', '@/data/*', '@/services/*', '@/app/*'], 'The UI kit knows nothing about the app.'),
  forbid(['src/features/**'], ['@/app/*', '@/navigation/*'], 'Features do not depend on routes or navigation.'),
]);
