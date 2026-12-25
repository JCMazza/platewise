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

/**
 * Enforced in the tests: `waitFor` gets a callback that answers at once, never an async one. The
 * selector only sees an `async` function that is written into the call: not one that is passed
 * by its name, and not a plain function that returns a promise.
 */
const noAsyncWaitFor = {
  files: ['__tests__/**'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: 'CallExpression:matches([callee.name="waitFor"], [callee.property.name="waitFor"]) > :function[async=true]:first-child',
        message:
          'Give waitFor a callback that is not async. Under the fake clock an async one can leave React inside act() when waitFor ' +
          'returns, and the tests after it then fail or pass by chance. See the notes at the top of __tests__/support/open-app.tsx.',
      },
    ],
  },
};

/**
 * Enforced: screens are opened with `router.navigate`. A second tap on the same button, before the
 * screen has slid in, then changes nothing. `router.push` opened a second copy of the screen, and
 * going back once seemed to do nothing.
 */
const noPush = {
  files: ['src/**'],
  rules: {
    'no-restricted-properties': ['error', { object: 'router', property: 'push', message: 'Use router.navigate: a double tap must not open the screen twice.' }],
  },
};

module.exports = defineConfig([
  expoConfig,
  { ignores: ['.expo/**', 'dist/**', 'android/**', 'ios/**'] },
  forbid(['src/ui/**'], ['@/features/*', '@/data/*', '@/services/*', '@/app/*'], 'The UI kit knows nothing about the app.'),
  forbid(['src/features/**'], ['@/app/*', '@/navigation/*'], 'Features do not depend on routes or navigation.'),
  noAsyncWaitFor,
  noPush,
]);
