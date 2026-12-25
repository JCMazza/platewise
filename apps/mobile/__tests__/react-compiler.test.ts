import { Button } from '@/ui/controls';

/**
 * The app is built with the React Compiler, and jest.config.js sends the app's own code through
 * it as well. If a change to the configuration ever switches that off without anyone noticing,
 * the tests would go on passing against code that never ships. This test notices.
 */
it('the tests run the app code as the React Compiler leaves it', () => {
  expect(String(Button)).toMatch(/compilerRuntime/i);
});
