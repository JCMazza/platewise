import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';
import withSharedPicture from '../plugins/with-shared-picture';

// Android ends an app in the background and starts it again when it is needed. A picture that another app shares at that moment
// must not be lost, and one that was shared before must not come again. MainActivity.kt decides both, and Expo writes that file
// from a template of its own.

const CONFIG: ExpoConfig = { name: 'Platewise', slug: 'platewise', scheme: 'platewise' };
const MAIN_ACTIVITY = 'package/android/app/src/main/java/com/helloworld/MainActivity.kt';

/** The activity as the installed version of Expo writes it. The archive goes in as input, because some versions of tar take `C:` for the name of a computer. */
const TEMPLATE = execFileSync('tar', ['-xzOf', '-', MAIN_ACTIVITY], { input: readFileSync(require.resolve('expo/template.tgz')) })
  .toString('utf8')
  .replaceAll('\r\n', '\n');

/** The activity as it comes out of the plugin. */
async function built(contents: string): Promise<string> {
  const { mods } = withSharedPicture({ ...CONFIG }) as ExpoConfig & { mods?: { android?: Record<string, (config: unknown) => Promise<unknown>> } };
  const modResults = { language: 'kt', contents };
  await mods?.android?.mainActivity?.({ ...CONFIG, modResults, modRequest: { nextMod: undefined } });
  return modResults.contents;
}

/** What a function of the activity does, line by line and without the comments. */
function steps(name: string, activity: string): string[] {
  const [, body = ''] = new RegExp(`override fun ${name}\\([^)]*\\) \\{\\n(.*?)\\n  \\}\\n`, 's').exec(activity) ?? [];
  return body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !line.startsWith('//'));
}

describe('a picture shared into the Android app', () => {
  it('is the first thing the app asks for when Android had ended it', async () => {
    const activity = await built(TEMPLATE);
    expect(activity).toContain('private val sharedPicture = Uri.parse("platewise://expo-sharing")');
    expect(steps('onNewIntent', activity)).toEqual([
      'super.onNewIntent(intent)',
      'if (intent.action == Intent.ACTION_SEND) setIntent(Intent(Intent.ACTION_VIEW, sharedPicture))',
    ]);
  });

  it('does not come again when Android starts the app once more, or somebody opens it from the recent apps', async () => {
    // expo-sharing looks at the intent in super.onCreate, so an old one has to be gone by then.
    expect(steps('onCreate', await built(TEMPLATE)).slice(-3)).toEqual([
      'val isOld = savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0',
      'if (isOld && (intent.action == Intent.ACTION_SEND || intent.data == sharedPicture)) intent = Intent(Intent.ACTION_MAIN)',
      'super.onCreate(null)',
    ]);
  });

  it('is taken care of once, however often the Android project is written', async () => {
    const activity = await built(TEMPLATE);
    expect(await built(activity)).toBe(activity);
    expect(activity.match(/fun onNewIntent/g)).toHaveLength(1);
  });

  it.each(['import android.os.Bundle\n', 'class MainActivity : ReactActivity() {\n', '    super.onCreate(null)\n'])(
    'stops the build instead of being lost when the activity of Expo no longer has the line %j',
    async (line) => {
      expect(TEMPLATE).toContain(line);
      await expect(built(TEMPLATE.replace(line, '\n'))).rejects.toThrow('with-shared-picture');
    },
  );
});
