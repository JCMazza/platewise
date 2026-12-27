// Writes the list behind "Open-source licenses" in the app: every open-source package that is part
// of it, with its version, the name of its licence and the full text of that. Run it again when
// apps/mobile/__tests__/licenses-list.test.ts asks for it, which it does as soon as one of these
// packages has another version, or the app a new one:
//
//   node tools/licenses/build.mjs
//
// It needs the installed packages (`pnpm install`) and nothing else, and takes a minute or two.
// Which packages are part of the app, it learns from the tools that build the app:
//
// - Expo writes the bundles for Android and iOS into a temporary folder. Their source maps name
//   every file that went into them. That leaves out what expo and react-native bring along only
//   to build an app, such as Metro and Babel. One file of @expo/cli is in both bundles, the one
//   that loads their modules, so this package is listed.
// - The "autolinking" of Expo and that of React Native name the packages whose native code is
//   built into the app. What Gradle and CocoaPods fetch for them is no npm package, and not listed.
//
// The texts are the licence files that come with the packages. What is done about a package
// without one stands at `textsOf`, and the script says for which packages that was.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const APP = path.join(ROOT, 'apps/mobile');
const OUTPUT = path.join(APP, 'src/features/legal/licenses.data.json');
const EXPO = path.join(ROOT, 'node_modules/expo/bin/cli');
const AUTOLINKING = path.join(ROOT, 'node_modules/expo-modules-autolinking/bin/expo-modules-autolinking.js');
const PLATFORMS = ['android', 'ios'];

const LICENSE_FILE = /^(licen[cs]e|copying|notice)[^.]*(\.(md|txt))?$/i;
/** The licence of a project, and not that of a part of a package, such as LICENSE_FONT. */
const PROJECT_LICENSE = /^licen[cs]e(\.(md|txt))?$/i;
/**
 * Packages that name the MIT License and come without its text and without a copyright notice, as
 * does everything else of their project that is installed. Look at a package before you add it.
 */
const WITHOUT_TEXT = ['standard-navigation'];
const MIT_TERMS = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

/** The same order on every computer, whatever its system and its language are. */
const inOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Runs a tool of an installed package in the folder of the app and returns what it prints. */
async function run(tool, ...args) {
  const env = { ...process.env, CI: '1', EXPO_OFFLINE: '1', EXPO_NO_TELEMETRY: '1' };
  const { stdout } = await promisify(execFile)(process.execPath, [tool, ...args], { cwd: APP, env });
  return stdout;
}

/** The files that went into the bundle for a platform, each with its path from the root of the repository. */
async function filesInBundle(exported, platform) {
  const folder = path.join(exported, '_expo/static/js', platform);
  const files = [];
  for (const name of (await readdir(folder)).filter((entry) => entry.endsWith('.map'))) {
    const map = JSON.parse(await readFile(path.join(folder, name), 'utf8'));
    for (const section of map.sections ?? [{ map }]) files.push(...section.map.sources);
  }
  if (files.length === 0) throw new Error(`Expo wrote no source map for ${platform}.`);
  return files;
}

/** The folders of the packages with native code for a platform, each from the root of the repository. */
async function nativePackages(platform) {
  const expo = Object.values(JSON.parse(await run(AUTOLINKING, 'search', '--platform', platform, '--json')));
  const { dependencies } = JSON.parse(await run(AUTOLINKING, 'react-native-config', '--platform', platform, '--json'));
  // Some tools for developers are in an iPhone app only for as long as it is a debug build.
  const released = expo.filter(({ config }) => platform !== 'ios' || !config.apple?.debugOnly);
  const folders = [...released.map((entry) => entry.path), ...Object.values(dependencies).map((entry) => entry.root)];
  return folders.map((folder) => path.relative(ROOT, folder).replaceAll('\\', '/'));
}

/** The folder of every package in the app, with the platforms it is there for and its files in the bundles. */
async function findPackages() {
  const found = new Map();
  const add = (folder, platform, file) => {
    if (!found.has(folder)) found.set(folder, { platforms: new Set(), files: new Set() });
    found.get(folder).platforms.add(platform);
    if (file) found.get(folder).files.add(file);
  };
  const exported = await mkdtemp(path.join(tmpdir(), 'platewise-licenses-'));
  try {
    const platforms = PLATFORMS.flatMap((platform) => ['--platform', platform]);
    await run(EXPO, 'export', ...platforms, '--source-maps', '--no-minify', '--no-bytecode', '--output-dir', exported);
    for (const platform of PLATFORMS) {
      for (const source of await filesInBundle(exported, platform)) {
        // The packages of this repository are not in a node_modules, so they are left out here.
        const [, folder, file] = /^\/(.*node_modules\/(?:@[^/]+\/)?[^/]+)\/(.+)$/.exec(source) ?? [];
        if (folder) add(folder, platform, file);
      }
      for (const folder of await nativePackages(platform)) add(folder, platform);
    }
  } finally {
    await rm(exported, { recursive: true, force: true });
  }
  return found;
}

/**
 * The same words without the line breaks of a page of 80 characters, which would fall in the middle
 * of the lines of a phone. An empty line, or one of dashes, ends a paragraph. A line well short of
 * that page was ended on purpose, like a title or one of several copyright notices.
 */
function unwrap(text) {
  const paragraphs = [];
  let before = '';
  for (const line of text.split(/\r?\n/).map((part) => part.trim())) {
    if (/^-*$/.test(line)) {
      before = '';
      continue;
    }
    if (before) paragraphs.push(`${paragraphs.pop()}${before.length < 50 ? '\n' : ' '}${line}`);
    else paragraphs.push(line);
    before = line;
  }
  return paragraphs.join('\n\n');
}

/**
 * The licence files of a package. Most lie at its top. One further down is for code of others in
 * that folder, and counts when a file of the app comes from there. A package that ships compiled
 * code in build/ may have left such a file where it was, in src/.
 */
async function readLicenses(folder, files) {
  const places = new Set(['.']);
  for (const file of files) {
    for (let place = path.posix.dirname(file); place !== '.'; place = path.posix.dirname(place)) {
      places.add(place).add(place.replace(/^build(?=\/|$)/, 'src'));
    }
  }
  const licenses = [];
  for (const place of [...places].filter((name) => existsSync(path.join(ROOT, folder, name))).sort(inOrder)) {
    const entries = await readdir(path.join(ROOT, folder, place), { withFileTypes: true });
    const names = entries.filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name)).map((entry) => entry.name);
    for (const name of names.sort(inOrder)) {
      const file = path.posix.join(place, name);
      licenses.push({ file, text: unwrap(await readFile(path.join(ROOT, folder, file), 'utf8')) });
    }
  }
  return licenses;
}

/** What the package.json and the licence files of the packages say. One version can be installed in several places. */
async function readPackages(found) {
  const packages = new Map();
  for (const [folder, { platforms, files }] of found) {
    const { name, version, license, author, repository } = JSON.parse(await readFile(path.join(ROOT, folder, 'package.json'), 'utf8'));
    if (typeof license !== 'string') throw new Error(`${name} ${version} does not name its licence.`);
    const id = `${name}@${version}`;
    packages.set(id, {
      name,
      version,
      license,
      author: (author?.name ?? author)?.replace(/ *[<(].*/, ''),
      project: repository?.url ?? repository,
      platforms: platforms.union(packages.get(id)?.platforms ?? new Set()),
      licenses: await readLicenses(folder, files),
    });
  }
  return [...packages.values()].sort((a, b) => inOrder(a.name, b.name) || inOrder(a.version, b.version));
}

/**
 * The texts to show for a package. One without a licence file has that of its project, which other
 * packages from the same repository come with. Where there is none either, the list says what the
 * package says about itself, and that it has no copyright notice. It never makes one up.
 */
function textsOf({ name, version, license, author, project, licenses }, packages) {
  const texts = licenses.map(({ text }) => text);
  if (licenses.some(({ file }) => !file.includes('/'))) return texts;

  const siblings = packages.filter((other) => project && other.project === project);
  const shared = new Set(siblings.flatMap((other) => other.licenses.filter(({ file }) => PROJECT_LICENSE.test(file)).map(({ text }) => text)));
  if (shared.size > 1) throw new Error(`${name} ${version} has no licence file, and the packages of its project have different ones.`);
  if (shared.size === 1) {
    console.log(`${name} has no licence file. It is listed with the one of its project, ${project}`);
    return [...shared, ...texts];
  }

  if (!WITHOUT_TEXT.includes(name) || license !== 'MIT' || !author) {
    throw new Error(`${name} ${version} has no licence file, and no package of its project has one. See WITHOUT_TEXT in ${fileURLToPath(import.meta.url)}`);
  }
  console.log(`${name} has no licence file. It is listed with the terms of the MIT License and a note that there is no copyright notice`);
  const note = `This package names the MIT License and its author, ${author}. It comes without the text of the license and without a copyright notice. These are the terms of the MIT License:`;
  return [`${note}\n\n${MIT_TERMS}`, ...texts];
}

console.log('Building the app for Android and iOS, to see what goes into it');
const packages = await readPackages(await findPackages());
const texts = [];
const rows = packages.map((entry) => {
  const own = [...new Set(textsOf(entry, packages))];
  texts.push(...own.filter((text) => !texts.includes(text)));
  const row = { name: entry.name, version: entry.version, license: entry.license, texts: own.map((text) => texts.indexOf(text)) };
  return entry.platforms.size === PLATFORMS.length ? row : { ...row, only: [...entry.platforms][0] };
});
const lines = (values) => values.map((value) => JSON.stringify(value)).join(',\n');
await writeFile(OUTPUT, `{\n"packages": [\n${lines(rows)}\n],\n"texts": [\n${lines(texts)}\n]\n}\n`);
console.log(`${rows.length} packages with ${texts.length} texts written to ${OUTPUT}`);
