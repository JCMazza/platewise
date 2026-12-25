const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
const { mkdir, writeFile } = require('node:fs/promises');
const path = require('node:path');

const ON_THIS_COMPUTER = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/;
const RESOURCE = 'network_security_config';

const RULES = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <domain-config cleartextTrafficPermitted="true">
    <domain includeSubdomains="false">localhost</domain>
    <domain includeSubdomains="false">127.0.0.1</domain>
  </domain-config>
</network-security-config>
`;

/**
 * Lets a release build for the device tests (e2e/README.md) talk to the server on this computer.
 *
 * Android refuses plain HTTP in a release build, and it should: a server of the real product is
 * behind HTTPS. Only a build whose EXPO_PUBLIC_API_URL is an http address on this computer gets
 * an exception, and only for that computer. The config of any other build stays as it is.
 */
module.exports = function withLocalServer(config) {
  if (!ON_THIS_COMPUTER.test(process.env.EXPO_PUBLIC_API_URL ?? '')) return config;
  const withRules = withDangerousMod(config, [
    'android',
    async (mod) => {
      const folder = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, `${RESOURCE}.xml`), RULES);
      return mod;
    },
  ]);
  return withAndroidManifest(withRules, (mod) => {
    AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults).$['android:networkSecurityConfig'] = `@xml/${RESOURCE}`;
    return mod;
  });
};
