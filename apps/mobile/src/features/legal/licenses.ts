import data from './licenses.data.json';

/** An open-source package that is part of the app. */
export interface LicensedPackage {
  name: string;
  version: string;
  /** In short, as the package itself gives it. `licenseName` writes it out. */
  license: string;
  /** Which of the texts belong to it, for `paragraphsOf`. A font has one of its own, next to that of the package around it. */
  texts: readonly number[];
  /** The one kind of phone it is there for, if it is not on both. */
  only?: string;
}

/** The packages in the app on this kind of phone. The data comes from tools/licenses/build.mjs, which looks at what is installed. */
export function packagesOn(platform: string | undefined): LicensedPackage[] {
  const packages: readonly LicensedPackage[] = data.packages;
  return packages.filter(({ only }) => !only || only === platform);
}

const LICENSE_NAMES: Readonly<Record<string, string>> = {
  'Apache-2.0': 'Apache License 2.0',
  ISC: 'ISC License',
  MIT: 'MIT License',
  'OFL-1.1': 'SIL Open Font License 1.1',
};

/** “MIT AND OFL-1.1” in words that say what it is. */
export const licenseName = (license: string): string =>
  license.split(' AND ').map((short) => LICENSE_NAMES[short] ?? short).join(' and ');

/** The paragraphs of a text. Many packages share theirs with others, so the data has each text once. */
export const paragraphsOf = (text: number): string[] => data.texts[text]?.split('\n\n') ?? [];
