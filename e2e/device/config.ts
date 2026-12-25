import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `dev` is a development build that loads its JavaScript from Metro. `standalone` is a build
 * with the JavaScript inside, such as a preview or release build.
 */
export type BuildKind = 'dev' | 'standalone';

export interface DeviceTestConfig {
  appId: string;
  scheme: string;
  build: BuildKind;
  /** Where Metro runs on this computer. Only a `dev` build uses it. */
  metroUrl: string;
  /** Where the Platewise API runs on this computer. It must be in demo mode. Not a setting: see API_URL. */
  apiUrl: string;
  /** Screenshots go here. The folder is not committed. */
  artifactsDir: string;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));

/**
 * A development build looks for the API on port 8787 of the computer Metro runs on, whatever is
 * said here. A setting could therefore only make the checks ask one server while the app talks
 * to another, so there is none.
 */
const API_URL = 'http://localhost:8787';

function buildKind(value: string | undefined): BuildKind {
  if (value === undefined || value === '' || value === 'dev') return 'dev';
  if (value === 'standalone') return 'standalone';
  throw new Error(`PLATEWISE_E2E_BUILD must be "dev" or "standalone", not "${value}".`);
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): DeviceTestConfig {
  return {
    appId: env.PLATEWISE_E2E_APP_ID || 'app.platewise.mobile',
    scheme: env.PLATEWISE_E2E_SCHEME || 'platewise',
    build: buildKind(env.PLATEWISE_E2E_BUILD),
    metroUrl: (env.PLATEWISE_E2E_METRO_URL || 'http://localhost:8081').replace(/\/$/, ''),
    apiUrl: API_URL,
    artifactsDir: path.resolve(HERE, '..', 'artifacts', 'device'),
  };
}

/** The port of a local address, which the device reaches through `adb reverse`. */
export function localPort(url: string): number {
  const parsed = new URL(url);
  if (parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
    throw new Error(`${url} is not on this computer. The device tests only talk to local servers.`);
  }
  if (parsed.port) return Number(parsed.port);
  return parsed.protocol === 'https:' ? 443 : 80;
}

/**
 * The link that opens the app. A development build is told where Metro is, and to keep its own
 * developer menu, tools button and first-run sheet off the screen.
 */
export function launchUrl(config: DeviceTestConfig): string | undefined {
  if (config.build !== 'dev') return undefined;
  const query = [
    `url=${encodeURIComponent(config.metroUrl)}`,
    '__expo_disable_fab=1',
    '__expo_disable_auto_launch=1',
    '__expo_disable_onboarding=1',
  ];
  return `${config.scheme}://expo-development-client/?${query.join('&')}`;
}
