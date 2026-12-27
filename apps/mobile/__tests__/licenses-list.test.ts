import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import data from '@/features/legal/licenses.data.json';

// The licences in the app against the packages that are installed. Which packages are in the app is not worked out again here: that
// takes a build of it for both kinds of phone, and the script makes one.

const SCRIPT = 'node tools/licenses/build.mjs';
const ROOT = path.resolve(__dirname, '../../..');
const APP = path.join(ROOT, 'apps/mobile');
/** Dependencies of the app that no phone gets. `react-dom` is there for the parts of Expo that also run in a browser. */
const NOT_ON_A_PHONE = ['react-dom'];

interface Manifest {
  version: string;
  license?: string;
  author?: string | { name: string };
  repository?: string | { url: string };
  dependencies?: Record<string, string>;
}

const readManifest = (folder: string): Manifest => JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));

/** Every `node_modules` below a folder. A package that needs another version than the rest has it in one of its own. */
function modulesIn(folder: string): string[] {
  const modules = path.join(folder, 'node_modules');
  if (!existsSync(modules)) return [];
  const names = readdirSync(modules).flatMap((name) => (name.startsWith('@') ? readdirSync(path.join(modules, name)).map((part) => path.join(name, part)) : [name]));
  return [modules, ...names.flatMap((name) => modulesIn(path.join(modules, name)))];
}
/** Those at the top come first, which are the ones that the app itself looks into. */
const MODULES = [APP, ROOT].flatMap(modulesIn).sort((a, b) => a.split('node_modules').length - b.split('node_modules').length);

/** A package in every version that is installed. The one the app itself uses comes first. */
const installed = (name: string) =>
  MODULES.map((modules) => path.join(modules, name))
    .filter((folder) => existsSync(path.join(folder, 'package.json')))
    .map((folder) => ({ folder, manifest: readManifest(folder) }));

const LIST = data.packages.map((entry) => ({ ...entry, found: installed(entry.name).find(({ manifest }) => manifest.version === entry.version) }));

/** The words of a text. Where its lines end depends on the system and on the width of a page, and a line of dashes is only there for the eye. */
const wordsOf = (text: string) => text.split(/\s+/).filter((word) => /[^-]/.test(word)).join(' ');

const licensesIn = (folder: string, files: RegExp) =>
  readdirSync(folder).filter((file) => files.test(file)).map((file) => wordsOf(readFileSync(path.join(folder, file), 'utf8')));

/** The licence of a project, from the other packages in the list that come from its repository. */
function licensesOf(project: Manifest['repository']) {
  const address = (repository: Manifest['repository']) => (typeof repository === 'string' ? repository : repository?.url);
  return LIST.flatMap(({ found }) => (found && address(found.manifest.repository) === address(project) ? licensesIn(found.folder, /^licen[cs]e(\.|$)/i) : []));
}

/** What is wrong with an entry of the list, or nothing. */
function faultIn({ name, version, license, texts, found }: (typeof LIST)[number]): string | undefined {
  if (!found) return `${name}: ${version} is in the list, and installed is ${installed(name).map(({ manifest }) => manifest.version).join(' and ') || 'none'}`;
  const { folder, manifest } = found;
  if (license !== manifest.license) return `${name}: ${license} is in the list, and the package names ${manifest.license}`;

  const listed = texts.map((text) => wordsOf(data.texts[text] ?? ''));
  const own = licensesIn(folder, /^(licen[cs]e|copying|notice)/i);
  const expected = own.length > 0 ? own : licensesOf(manifest.repository);
  if (expected.length > 0) return expected.every((text) => listed.includes(text)) ? undefined : `${name}: its licence has another text`;
  // Its whole project comes without one. The list then says what the package says about itself.
  const author = typeof manifest.author === 'string' ? manifest.author.replace(/ *[<(].*/, '') : manifest.author?.name;
  return author && listed.some((text) => text.includes(author) && text.includes(license)) ? undefined : `${name}: its text does not name its author and its licence`;
}

/** Fails with everything that is wrong, and with what to do about it. */
function expectNone(faults: (string | undefined)[]) {
  const found = faults.filter((fault) => fault !== undefined);
  if (found.length > 0) throw new Error(`The list of licences is out of date. Run “${SCRIPT}” and commit the file it writes.\n${found.join('\n')}`);
}

describe('the list of licences in the app', () => {
  it('has every dependency of the app that ends up on a phone, in the version that is installed', () => {
    const dependencies = Object.keys(readManifest(APP).dependencies ?? {}).filter((name) => !name.startsWith('@platewise/') && !NOT_ON_A_PHONE.includes(name));
    expect(dependencies).toContain('expo');
    expectNone(
      dependencies.map((name) => {
        const version = installed(name)[0]?.manifest.version;
        return LIST.some((entry) => entry.name === name && entry.version === version) ? undefined : `${name}: ${version} is installed and not in the list`;
      }),
    );
  });

  it('has every package as it is installed, with its version and the text of its licence', () => {
    expect(LIST).not.toEqual([]);
    expectNone(LIST.map(faultIn));
  });
});
