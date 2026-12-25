const { withFinalizedMod, withXcodeProject } = require('expo/config-plugins');
const { readFile, writeFile } = require('node:fs/promises');
const path = require('node:path');

const EXTENSION = 'expo-sharing-extension';
const MANIFEST = 'PrivacyInfo.xcprivacy';

/** What the extension of expo-sharing does that Apple wants a reason for, and the reason by Apple's own code. */
const REASONS = {
  // It hands what was shared over to the app in settings that only the two of them can read.
  NSPrivacyAccessedAPICategoryUserDefaults: '1C8F.1',
  // It looks at the age of its own copies to delete the old ones.
  NSPrivacyAccessedAPICategoryFileTimestamp: 'C617.1',
};

const PRIVACY = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
  <dict>
    <key>NSPrivacyTracking</key>
    <false/>
    <key>NSPrivacyTrackingDomains</key>
    <array/>
    <key>NSPrivacyCollectedDataTypes</key>
    <array/>
    <key>NSPrivacyAccessedAPITypes</key>
    <array>
${Object.entries(REASONS)
  .map(
    ([kind, reason]) => `      <dict>
        <key>NSPrivacyAccessedAPIType</key>
        <string>${kind}</string>
        <key>NSPrivacyAccessedAPITypeReasons</key>
        <array>
          <string>${reason}</string>
        </array>
      </dict>`,
  )
  .join('\n')}
    </array>
  </dict>
</plist>
`;

/** Has Xcode copy the manifest into the extension. The ready-made helper of the library only finds the resources of the app itself. */
function addManifest(project) {
  const { PBXNativeTarget: targets, PBXResourcesBuildPhase: steps } = project.hash.project.objects;
  const step = targets[project.findTargetKey(EXTENSION)]?.buildPhases.map(({ value }) => steps[value]).find(Boolean);
  const group = project.findPBXGroupKey({ name: EXTENSION });
  if (!step || !group) throw new Error(`with-share-extension: ${EXTENSION} is not in the Xcode project`);
  if (step.files.some(({ comment }) => comment.startsWith(MANIFEST))) return;
  const file = { basename: MANIFEST, path: MANIFEST, group: 'Resources', sourceTree: '"<group>"', lastKnownFileType: 'text.xml' };
  Object.assign(file, { uuid: project.generateUuid(), fileRef: project.generateUuid() });
  project.addToPbxFileReferenceSection(file);
  project.addToPbxBuildFileSection(file);
  project.addToPbxGroup(file, group);
  step.files.push({ value: file.uuid, comment: `${MANIFEST} in Resources` });
}

/**
 * Finishes the entry of the app in the share sheet of the iPhone.
 *
 * What the share sheet shows there is a small program of its own, which expo-sharing adds. It is named after its target in Xcode
 * instead of the app, and it lacks the privacy manifest that Apple asks of every program in an upload. expo-sharing has no setting
 * for either. In app.json this plugin has to stand in front of expo-sharing: the changes to the Xcode project are made in reverse
 * order.
 */
module.exports = function withShareExtension(config) {
  const withManifest = withXcodeProject(config, (mod) => {
    addManifest(mod.modResults);
    return mod;
  });
  // expo-sharing writes its files anew every time, so they are changed at the very end.
  return withFinalizedMod(withManifest, [
    'ios',
    async (mod) => {
      const folder = path.join(mod.modRequest.platformProjectRoot, EXTENSION);
      const infoPlist = path.join(folder, 'Info.plist');
      const plist = await readFile(infoPlist, 'utf8');
      const named = plist.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*/, (_all, start) => start + mod.name);
      if (named === plist) throw new Error(`with-share-extension: no name to change in ${EXTENSION}/Info.plist`);
      await writeFile(infoPlist, named);
      await writeFile(path.join(folder, MANIFEST), PRIVACY);
      return mod;
    },
  ]);
};
