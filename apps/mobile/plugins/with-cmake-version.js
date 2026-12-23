const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Sets the CMake version the app's native code is built with.
 *
 * The Android Gradle plugin defaults to CMake 3.22.1, whose bundled ninja cannot
 * create paths longer than 260 characters. React Native's generated files go past
 * that on Windows, so the build stops with "ninja: error: mkdir(...)". Newer
 * versions handle long paths. macOS and Linux build the same either way.
 */
module.exports = function withCmakeVersion(config, { version }) {
  return withAppBuildGradle(config, (mod) => {
    const line = `    externalNativeBuild { cmake { version = "${version}" } }`;
    if (!mod.modResults.contents.includes(line)) {
      const updated = mod.modResults.contents.replace(/^android \{\r?$/m, `android {\n${line}`);
      if (updated === mod.modResults.contents) {
        throw new Error('with-cmake-version: no "android {" block in app/build.gradle');
      }
      mod.modResults.contents = updated;
    }
    return mod;
  });
};
