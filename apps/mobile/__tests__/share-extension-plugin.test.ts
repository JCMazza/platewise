import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { ExpoConfig } from 'expo/config';
import { compileModsAsync } from 'expo/config-plugins';
import withExpoSharing from 'expo-sharing/plugin/build/withShareExtension';
import app from '../app.json';
import withShareExtension from '../plugins/with-share-extension';

// The share sheet of an iPhone lists a small program of its own for the app. expo-sharing adds that program, with a technical name
// that nobody who looks for Platewise would recognize, and without the privacy manifest that Apple wants from it. These tests have
// both plugins write the iPhone project from the template of the installed version of Expo.

/** The two plugins, in the order of the app. */
const SHARING = app.expo.plugins.flatMap((entry) => {
  const [name, options] = Array.isArray(entry) ? entry : [entry, undefined];
  if (name === './plugins/with-share-extension') return [(config: ExpoConfig): ExpoConfig => withShareExtension(config)];
  return name === 'expo-sharing' ? [(config: ExpoConfig): ExpoConfig => withExpoSharing(config, options as Parameters<typeof withExpoSharing>[1])] : [];
});

let folder = '';

beforeEach(() => {
  // expo-sharing has advice for whoever writes the project, and none of it is about these tests.
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  folder = mkdtempSync(path.join(tmpdir(), 'platewise-iphone-'));
  // The archive goes in as input, because some versions of tar take `C:` for the name of a computer.
  execFileSync('tar', ['-xzf', '-', 'package/ios'], { cwd: folder, input: readFileSync(require.resolve('expo/template.tgz')) });
});

afterEach(() => {
  jest.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});

/** Writes the iPhone project, as `expo prebuild` does. */
async function writeProject(plugins = SHARING): Promise<void> {
  const projectRoot = path.join(folder, 'package');
  const config: ExpoConfig = {
    name: 'Platewise',
    slug: 'platewise',
    scheme: 'platewise',
    ios: { bundleIdentifier: 'app.platewise.mobile' },
    _internal: { projectRoot },
  };
  await compileModsAsync(plugins.reduce((changed, plugin) => plugin(changed), config), { projectRoot, platforms: ['ios'] });
}

const read = (...file: string[]) => readFileSync(path.join(folder, 'package', 'ios', ...file), 'utf8');

/** What Xcode copies into the program behind the share sheet. */
function resources(): (string | undefined)[] {
  const xcode = read('HelloWorld.xcodeproj', 'project.pbxproj');
  const [, steps = ''] = /expo-sharing-extension \*\/ = \{\s+isa = PBXNativeTarget;.*?buildPhases = \((.*?)\);/s.exec(xcode) ?? [];
  return [...steps.matchAll(/([0-9A-F]{24}) \/\*/g)].flatMap(([, id]) => {
    const [, files = ''] = new RegExp(`${id} /\\*[^*]*\\*/ = \\{\\s+isa = PBXResourcesBuildPhase;.*?files = \\((.*?)\\);`, 's').exec(xcode) ?? [];
    return [...files.matchAll(/\/\* (.*?) in Resources \*\//g)].map(([, name]) => name);
  });
}

describe('the share sheet of an iPhone', () => {
  it('calls the app Platewise', async () => {
    await writeProject();
    expect(read('expo-sharing-extension', 'Info.plist')).toMatch(/<key>CFBundleDisplayName<\/key>\s*<string>Platewise<\/string>/);
  });

  it('comes with the privacy manifest that Apple asks for', async () => {
    await writeProject();
    const manifest = read('expo-sharing-extension', 'PrivacyInfo.xcprivacy');
    expect([...manifest.matchAll(/<string>([^<]*)<\/string>/g)].map(([, value]) => value)).toEqual([
      'NSPrivacyAccessedAPICategoryUserDefaults',
      '1C8F.1',
      'NSPrivacyAccessedAPICategoryFileTimestamp',
      'C617.1',
    ]);
    // A file that lies in the folder and is not on this list would never reach a phone.
    expect(resources()).toEqual(['PrivacyInfo.xcprivacy']);
  });

  it('is taken care of once, however often the project is written', async () => {
    await writeProject();
    await writeProject();
    expect(read('expo-sharing-extension', 'Info.plist')).toContain('<string>Platewise</string>');
    expect(resources()).toEqual(['PrivacyInfo.xcprivacy']);
  });

  it('stops the build when what expo-sharing adds is not where it was', async () => {
    await expect(writeProject([withShareExtension])).rejects.toThrow('with-share-extension');
  });
});
