const preset = require('jest-expo/jest-preset');

// The pattern under which jest-expo registers the transformer for all code.
const ALL_CODE = '\\.[jt]sx?$';
// The app's own code. Jest tries this pattern before the one of the preset.
const APP_CODE = `[/\\\\]mobile[/\\\\]src[/\\\\].+${ALL_CODE}`;

const transformer = preset.transform[ALL_CODE];
if (!Array.isArray(transformer)) {
  throw new Error(`jest-expo no longer registers its transformer under ${ALL_CODE}. Bring jest.config.js in line with it.`);
}
const [babelJest, babelOptions] = transformer;

/** What the tests of either phone have in common. The app's code is compiled for the phone it is tested on. */
const testsOn = (platform) => ({
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transform: {
    // The app is built with the React Compiler (app.json), which jest-expo leaves switched off.
    // Here the app's own code goes through it too, so the tests run what the phone runs.
    // The test files stay as they are: a component inside a jest.mock() factory cannot be compiled.
    [APP_CODE]: [babelJest, { ...babelOptions, caller: { ...babelOptions.caller, platform, supportsReactCompiler: true } }],
  },
  transformIgnorePatterns: [
    'node_modules/(?!(.pnpm|(jest-)?react-native|@react-native(-community)?|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|@platewise/.*|standard-navigation))',
  ],
});

/** @type {import('jest').Config} */
module.exports = {
  maxWorkers: '50%',
  // Whole-app tests render every screen with its navigation. On a busy machine one of them can
  // take several seconds, which is past the five that Jest allows by default. It counts only here:
  // Jest passes over a time limit that is set for one of the projects.
  testTimeout: 30_000,
  projects: [
    {
      ...testsOn('ios'),
      displayName: 'iPhone',
      preset: 'jest-expo',
      testPathIgnorePatterns: ['/node_modules/', '/support/', '/on-android\\.test\\.tsx$'],
    },
    {
      // In a few places the app goes another way on Android, mostly in what a screen reader is told. These are the tests about them.
      ...testsOn('android'),
      displayName: 'Android',
      preset: 'jest-expo/android',
      testMatch: ['**/__tests__/on-android.test.tsx', '**/__tests__/review-notices.test.tsx'],
    },
  ],
};
