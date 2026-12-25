import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ExpoConfig } from 'expo/config';
import withLocalServer from '../plugins/with-local-server';

// An Android release build only talks HTTPS. The one exception is a build for the device tests, which
// talks to the server on this computer, and that exception must not find its way into any other build.

const CONFIG: ExpoConfig = { name: 'Platewise', slug: 'platewise' };

/** The config as it comes out of the plugin when the app is built to talk to this server. */
function builtFor(server: string | undefined) {
  if (server === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = server;
  return withLocalServer({ ...CONFIG }) as ExpoConfig & { mods?: { android?: Record<string, (config: unknown) => Promise<unknown>> } };
}

const before = process.env.EXPO_PUBLIC_API_URL;
let folder = '';

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'platewise-plugin-'));
});

afterEach(() => {
  if (before === undefined) delete process.env.EXPO_PUBLIC_API_URL;
  else process.env.EXPO_PUBLIC_API_URL = before;
  rmSync(folder, { recursive: true, force: true });
});

describe('plain HTTP in an Android build', () => {
  it.each([
    undefined,
    '',
    'https://api.example.com',
    'https://localhost:8787',
    'http://api.example.com',
    'http://192.168.1.20:8787',
    'http://localhost.example.com',
    'http://localhost:8787@example.com',
  ])('stays off when the server is %s', (server) => {
    expect(builtFor(server)).toEqual(CONFIG);
  });

  it.each(['http://localhost:8787', 'http://127.0.0.1:8787/'])('is allowed to this computer, and to nothing else, when the server is %s', async (server) => {
    const { mods } = builtFor(server);
    const manifest = { manifest: { application: [{ $: { 'android:name': '.MainApplication' } }] } };
    const modRequest = { platformProjectRoot: folder, nextMod: undefined };
    await mods?.android?.manifest?.({ ...CONFIG, modResults: manifest, modRequest });
    await mods?.android?.dangerous?.({ ...CONFIG, modResults: {}, modRequest });

    expect(manifest.manifest.application[0]?.$).toEqual({
      'android:name': '.MainApplication',
      'android:networkSecurityConfig': '@xml/network_security_config',
    });
    const resources = path.join(folder, 'app', 'src', 'main', 'res', 'xml');
    expect(readdirSync(resources)).toEqual(['network_security_config.xml']);
    const rules = readFileSync(path.join(resources, 'network_security_config.xml'), 'utf8');
    expect([...rules.matchAll(/<domain [^>]*>([^<]*)</g)].map(([, domain]) => domain)).toEqual(['localhost', '127.0.0.1']);
    // No rule for every server at once.
    expect(rules).not.toContain('base-config');
  });
});
