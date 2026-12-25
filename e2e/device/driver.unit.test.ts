import { describe, expect, it } from 'vitest';
import { chooseDevice, neverSent, parseDeviceList, quoteForDevice } from './adb';
import { launchUrl, localPort, readConfig } from './config';
import { isDemoHealth, isEnglish } from './preflight';
import {
  absent,
  centre,
  control,
  decodeXml,
  describeExpected,
  describeScreen,
  describeState,
  findAll,
  findControls,
  findFields,
  isWholeDump,
  meanBrightness,
  meets,
  parseHierarchy,
  screenWords,
} from './screen';

// The parts of the device driver that need no device.

const DUMP = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?><hierarchy rotation="0">
<node index="0" text="" class="android.widget.FrameLayout" content-desc="" clickable="false" enabled="true" bounds="[0,0][1080,2400]">
<node index="0" text="Today" class="android.widget.TextView" content-desc="" clickable="false" enabled="true" selected="false" bounds="[53,105][734,205]" />
<node index="1" text="" class="android.view.ViewGroup" content-desc="Log food" clickable="true" enabled="true" bounds="[860,2169][1028,2337]" />
<node index="2" text="Fish &amp; chips" class="android.widget.TextView" content-desc="" clickable="false" enabled="true" bounds="[53,900][500,960]" />
<node index="3" text="Hidden" class="android.widget.TextView" content-desc="" clickable="false" enabled="true" bounds="[0,0][0,0]" />
<node index="4" text="" class="android.view.ViewGroup" content-desc="Diary" clickable="true" enabled="true" selected="true" bounds="[70,2186][311,2320]" />
</node></hierarchy>UI hierchary dumped to: /dev/tty`;

describe('reading the screen', () => {
  const nodes = parseHierarchy(DUMP);

  it('lists every node with its text, label and place', () => {
    expect(nodes).toHaveLength(6);
    expect(nodes[1]).toMatchObject({ text: 'Today', label: '', clickable: false, bounds: { left: 53, top: 105, right: 734, bottom: 205 } });
    expect(nodes[2]).toMatchObject({ text: '', label: 'Log food', clickable: true });
    expect(nodes[5]).toMatchObject({ label: 'Diary', selected: true });
  });

  it('does not take the start of a dump, cut off on its way from the device, for a screen', () => {
    expect(isWholeDump(DUMP)).toBe(true);
    // What adb reports when it gives up on an answer that stopped coming: the first few hundred characters.
    const cutOff = `adb -s emulator-5554 exec-out uiautomator dump /dev/tty failed: ${DUMP.slice(0, 300)}`;
    expect(parseHierarchy(cutOff)).toHaveLength(1);
    expect(isWholeDump(cutOff)).toBe(false);
    expect(isWholeDump('ERROR: could not get idle state.')).toBe(false);
    expect(isWholeDump('')).toBe(false);
  });

  it('decodes what XML escapes', () => {
    expect(nodes[3]?.text).toBe('Fish & chips');
    expect(decodeXml('a &lt;b&gt; &quot;c&quot; &#39;d&#x27; &#10;e &unknown;')).toBe('a <b> "c" \'d\' \ne &unknown;');
  });

  it('reads the space that keeps a number and its unit together like any other', () => {
    const [node] = parseHierarchy('<node text="122\u00a0kcal" content-desc="Banana, 122&#160;kcal" bounds="[0,0][100,40]" />');
    expect(node).toMatchObject({ text: '122 kcal', label: 'Banana, 122 kcal' });
  });

  it('finds by exact text, by label and by pattern, and skips what has no size', () => {
    expect(findAll(nodes, 'Today')).toHaveLength(1);
    expect(findAll(nodes, 'Log food')).toHaveLength(1);
    expect(findAll(nodes, 'Log')).toHaveLength(0);
    expect(findAll(nodes, /^Fish/)).toHaveLength(1);
    expect(findAll(nodes, 'Hidden')).toHaveLength(0);
  });

  it('gives the same answer for a pattern with the global flag every time', () => {
    const pattern = /Today/g;
    expect(findAll(nodes, pattern)).toHaveLength(1);
    expect(findAll(nodes, pattern)).toHaveLength(1);
  });

  it('tells a text field from the label above it', () => {
    const form = parseHierarchy(
      `<node text="Name" class="android.widget.TextView" content-desc="" bounds="[53,300][400,350]" />` +
        `<node text="Pie" class="android.widget.EditText" content-desc="Name" bounds="[53,360][1028,500]" />`,
    );
    expect(findAll(form, 'Name')).toHaveLength(2);
    expect(findFields(form, 'Name')).toMatchObject([{ text: 'Pie', className: 'android.widget.EditText' }]);
    expect(findFields(form, 'Calories')).toEqual([]);
  });

  it('counts the words on a button that is switched off as switched off, and nothing after that button', () => {
    const form = parseHierarchy(
      `<node text="" class="android.view.ViewGroup" content-desc="" enabled="true" bounds="[0,0][1080,2400]">` +
        `<node text="" class="android.widget.Button" content-desc="Continue" enabled="false" bounds="[53,2018][1028,2160]">` +
        `<node text="Continue" class="android.widget.TextView" content-desc="" enabled="true" bounds="[448,2059][632,2117]" /></node>` +
        `<node text="Privacy" class="android.widget.TextView" content-desc="" enabled="true" bounds="[53,2219][1028,2267]" /></node>`,
    );
    expect(form.map(({ text, label, enabled }) => [text || label, enabled])).toEqual([
      ['', true],
      ['Continue', false],
      ['Continue', false],
      ['Privacy', true],
    ]);
  });

  it('tells a control and its state from the words inside it', () => {
    const settings = parseHierarchy(
      `<node text="" class="android.view.ViewGroup" content-desc="Hide numbers" checked="true" enabled="true" bounds="[107,534][975,730]">` +
        `<node text="Hide numbers" class="android.widget.TextView" content-desc="" checked="false" enabled="true" bounds="[244,555][822,608]" /></node>` +
        `<node text="" class="android.view.ViewGroup" content-desc="AI analysis" checked="false" enabled="true" bounds="[107,731][975,927]" />` +
        `<node text="" class="android.view.ViewGroup" content-desc="Diary" selected="true" enabled="true" bounds="[70,2186][311,2320]" />` +
        `<node text="" class="android.view.ViewGroup" content-desc="Off screen" checked="true" enabled="true" bounds="[0,2400][1080,2400]" />`,
    );
    expect(findAll(settings, 'Hide numbers')).toHaveLength(2);
    expect(findControls(settings, 'Hide numbers')).toMatchObject([{ label: 'Hide numbers', checked: true }]);
    expect(findControls(settings, 'Hide numbers', { checked: true })).toHaveLength(1);
    // The words inside are not checked, and must not pass for a switch that is off.
    expect(findControls(settings, 'Hide numbers', { checked: false })).toEqual([]);
    expect(findControls(settings, 'AI analysis', { checked: false })).toHaveLength(1);
    expect(findControls(settings, /^(Diary|Trends)$/, { selected: true, enabled: true })).toMatchObject([{ label: 'Diary' }]);
    expect(findControls(settings, 'Off screen')).toEqual([]);
  });

  it('puts a state into words for a failure message', () => {
    expect(describeState({})).toBe('');
    expect(describeState({ checked: true })).toBe('checked');
    expect(describeState({ selected: false, enabled: true })).toBe('enabled and not selected');
  });

  it('checks a screen for words, for controls in a state and for what has to be gone', () => {
    expect(meets(nodes, 'Today')).toBe(true);
    expect(meets(nodes, /^Fish/)).toBe(true);
    expect(meets(nodes, 'Tomorrow')).toBe(false);
    // "Hidden" has no size, so nobody sees it.
    expect(meets(nodes, 'Hidden')).toBe(false);
    expect(meets(nodes, absent('Hidden'))).toBe(true);
    expect(meets(nodes, absent('Today'))).toBe(false);
    expect(meets(nodes, control('Diary', { selected: true }))).toBe(true);
    expect(meets(nodes, control('Diary', { selected: false }))).toBe(false);
    expect(meets(nodes, control('Log food'))).toBe(true);
    // Text is not a control.
    expect(meets(nodes, control('Today'))).toBe(false);
  });

  it('puts an expectation into words for a failure message', () => {
    expect(describeExpected('Today')).toBe('Today');
    expect(describeExpected(/^Fish/)).toBe('/^Fish/');
    expect(describeExpected(absent('Sample result'))).toBe('nothing that says Sample result');
    expect(describeExpected(control('Continue'))).toBe('the control Continue');
    expect(describeExpected(control('Continue', { enabled: false }))).toBe('the control Continue, not enabled');
  });

  it('taps the middle of a node', () => {
    expect(centre({ left: 860, top: 2169, right: 1028, bottom: 2337 })).toEqual({ x: 944, y: 2253 });
  });

  it('lists the words on the screen once each', () => {
    expect(screenWords(nodes)).toEqual(['Today', 'Log food', 'Fish & chips', 'Diary']);
    expect(screenWords([...nodes, ...nodes])).toEqual(['Today', 'Log food', 'Fish & chips', 'Diary']);
  });

  it('describes the screen for a failure message', () => {
    expect(describeScreen(nodes)).toBe('"Today", "Log food", "Fish & chips", "Diary"');
    expect(describeScreen(nodes, 2)).toBe('"Today", "Log food", and 2 more');
  });
});

describe('telling light from dark', () => {
  /** What `screencap` prints for a screen of one colour per row, top to bottom. */
  function rawScreenshot(rows: readonly [number, number, number][], width = 24, header = 16): Buffer {
    const raw = Buffer.alloc(header + width * rows.length * 4);
    raw.writeUInt32LE(width, 0);
    raw.writeUInt32LE(rows.length, 4);
    raw.writeUInt32LE(1, 8);
    rows.forEach(([red, green, blue], y) => {
      for (let x = 0; x < width; x += 1) raw.set([red, green, blue, 255], header + (y * width + x) * 4);
    });
    return raw;
  }
  const WHITE = [255, 255, 255] as const;
  const BLACK = [0, 0, 0] as const;
  const rows = (count: number, colour: readonly [number, number, number]) => Array.from({ length: count }, (): [number, number, number] => [...colour]);

  it('measures a white screen as 1 and a black one as 0', () => {
    expect(meanBrightness(rawScreenshot(rows(48, WHITE)))).toBe(1);
    expect(meanBrightness(rawScreenshot(rows(48, BLACK)))).toBe(0);
  });

  it('takes the average over the whole screen', () => {
    expect(meanBrightness(rawScreenshot([...rows(24, WHITE), ...rows(24, BLACK)]))).toBeCloseTo(0.5);
  });

  it('finds green lighter than red, and red lighter than blue, as the eye does', () => {
    const [red, green, blue] = [[255, 0, 0], [0, 255, 0], [0, 0, 255]].map((colour) => meanBrightness(rawScreenshot(rows(12, colour as [number, number, number]))));
    expect(green).toBeGreaterThan(red as number);
    expect(red).toBeGreaterThan(blue as number);
  });

  it('reads the shorter header of older Android versions too', () => {
    expect(meanBrightness(rawScreenshot(rows(48, WHITE), 24, 12))).toBe(1);
  });

  it('refuses anything that is not a raw screenshot', () => {
    expect(() => meanBrightness(Buffer.from('\x89PNG\r\n'))).toThrow(/not a raw screenshot/);
    expect(() => meanBrightness(rawScreenshot(rows(48, WHITE)).subarray(0, 500))).toThrow(/not a raw screenshot/);
    expect(() => meanBrightness(Buffer.alloc(0))).toThrow(/not a raw screenshot/);
  });
});

describe('choosing a device', () => {
  const listing = 'List of devices attached\nemulator-5554\tdevice\nR58M123\tunauthorized\nemulator-5556\toffline\n\n';

  it('reads only the devices that are ready', () => {
    expect(parseDeviceList(listing)).toEqual(['emulator-5554']);
    expect(parseDeviceList('List of devices attached\r\n\r\n')).toEqual([]);
  });

  it('takes the only device, or the one asked for', () => {
    expect(chooseDevice(['emulator-5554'], undefined)).toBe('emulator-5554');
    expect(chooseDevice(['a', 'b'], 'b')).toBe('b');
  });

  it('explains what to do when the choice is not clear', () => {
    expect(() => chooseDevice([], undefined)).toThrow(/No Android device/);
    expect(() => chooseDevice(['a', 'b'], undefined)).toThrow(/PLATEWISE_E2E_DEVICE/);
    expect(() => chooseDevice(['a'], 'c')).toThrow(/not attached/);
  });

  it('sends a command again only when adb says that it never got to the device', () => {
    expect(neverSent('adb shell input tap 540 1200 failed: adb.exe: device offline')).toBe(true);
    expect(neverSent('adb shell wm size failed: adb.exe: error: failed to get feature set: device offline')).toBe(true);
    expect(neverSent("adb reverse --list failed: adb.exe: device 'emulator-5554' not found")).toBe(true);
    expect(neverSent('adb devices failed: error: no devices/emulators found')).toBe(true);
    // The command ran, or may have: what went wrong is its own business.
    expect(neverSent('adb shell pm clear app.platewise.mobile failed: Failed')).toBe(false);
    expect(neverSent('adb shell nosuch failed: /system/bin/sh: nosuch: inaccessible or not found')).toBe(false);
    expect(neverSent('adb shell input tap 540 1200 failed: error: closed')).toBe(false);
  });

  it('quotes words for the shell on the device', () => {
    expect(quoteForDevice('two%swords')).toBe("'two%swords'");
    expect(quoteForDevice("it's")).toBe(`'it'\\''s'`);
  });
});

describe('settings', () => {
  it('defaults to a development build on the usual local ports', () => {
    const config = readConfig({});
    expect(config).toMatchObject({
      appId: 'app.platewise.mobile',
      build: 'dev',
      metroUrl: 'http://localhost:8081',
      apiUrl: 'http://localhost:8787',
    });
    expect(config.artifactsDir.replaceAll('\\', '/')).toMatch(/e2e\/artifacts\/device$/);
  });

  it('reads overrides and rejects an unknown build kind', () => {
    const config = readConfig({ PLATEWISE_E2E_BUILD: 'standalone', PLATEWISE_E2E_METRO_URL: 'http://localhost:8095/' });
    expect(config.build).toBe('standalone');
    expect(config.metroUrl).toBe('http://localhost:8095');
    expect(() => readConfig({ PLATEWISE_E2E_BUILD: 'release' })).toThrow(/"dev" or "standalone"/);
  });

  it('checks the server the app talks to, which no setting can move', () => {
    expect(readConfig({ PLATEWISE_E2E_API_URL: 'http://localhost:9999' }).apiUrl).toBe('http://localhost:8787');
  });

  it('opens a development build on Metro with the developer overlays off', () => {
    expect(launchUrl(readConfig({ PLATEWISE_E2E_METRO_URL: 'http://localhost:8095' }))).toBe(
      'platewise://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8095&__expo_disable_fab=1&__expo_disable_auto_launch=1&__expo_disable_onboarding=1',
    );
    expect(launchUrl(readConfig({ PLATEWISE_E2E_BUILD: 'standalone' }))).toBeUndefined();
  });

  it('only forwards ports of this computer', () => {
    expect(localPort('http://localhost:8787')).toBe(8787);
    expect(localPort('http://127.0.0.1')).toBe(80);
    expect(() => localPort('https://api.example.com')).toThrow(/not on this computer/);
  });
});

describe('the demo-mode check', () => {
  it('accepts only an API that says it runs without a model key', () => {
    expect(isDemoHealth('{"status":"ok","demo":true}')).toBe(true);
    expect(isDemoHealth('{"status":"ok","demo":false}')).toBe(false);
    expect(isDemoHealth('{"status":"ok"}')).toBe(false);
    expect(isDemoHealth('not json')).toBe(false);
    expect(isDemoHealth(undefined)).toBe(false);
  });
});

describe('the language check', () => {
  it('knows English in the ways a device writes it, and nothing else', () => {
    expect(isEnglish('en-US')).toBe(true);
    expect(isEnglish('en-GB\n')).toBe(true);
    expect(isEnglish('en_AU')).toBe(true);
    expect(isEnglish('en')).toBe(true);
    expect(isEnglish('de-DE')).toBe(false);
    expect(isEnglish('eng')).toBe(false);
    expect(isEnglish('')).toBe(false);
  });
});
