const { withMainActivity } = require('expo/config-plugins');

/** Every piece of code that goes into MainActivity.kt, and the line of Expo's template it goes in front of or behind. */
function changes(link) {
  return [
    {
      before: 'import android.os.Bundle',
      code: `import android.content.Intent
import android.net.Uri
`,
    },
    {
      after: 'class MainActivity : ReactActivity() {\n',
      code: `  private val sharedPicture = Uri.parse("${link}")

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    // While the app is still starting, nobody hears of a picture that is shared now. The first link JavaScript asks for is this one.
    if (intent.action == Intent.ACTION_SEND) setIntent(Intent(Intent.ACTION_VIEW, sharedPicture))
  }

`,
    },
    {
      before: '    super.onCreate(null)',
      code: `    // An app that Android starts again, or that is opened from the recent apps, gets the intent it was once opened with. A picture
    // in that one was dealt with back then.
    val isOld = savedInstanceState != null || (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0
    if (isOld && (intent.action == Intent.ACTION_SEND || intent.data == sharedPicture)) intent = Intent(Intent.ACTION_MAIN)
`,
    },
  ];
}

/**
 * Takes in a picture that is shared after Android has ended the app in the background, and takes in no picture twice.
 *
 * Android then starts the app with the intent it was first opened with and hands over the new one a moment later, before any
 * JavaScript runs. expo-sharing takes the old one for a new share, and announces the new one while nobody is listening.
 */
module.exports = function withSharedPicture(config) {
  return withMainActivity(config, (mod) => {
    for (const { before, after, code } of changes(`${config.scheme}://expo-sharing`)) {
      if (mod.modResults.contents.includes(code)) continue;
      const updated = mod.modResults.contents.replace(before ?? after, (line) => (before ? code + line : line + code));
      if (updated === mod.modResults.contents) {
        throw new Error(`with-shared-picture: no "${(before ?? after).trim()}" in MainActivity.kt`);
      }
      mod.modResults.contents = updated;
    }
    return mod;
  });
};
