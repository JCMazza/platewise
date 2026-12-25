import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { Adb, quoteForDevice } from './adb';
import { launchUrl, localPort, readConfig, type DeviceTestConfig } from './config';
import { checkEnvironment } from './preflight';
import {
  centre,
  control,
  describeExpected,
  describeScreen,
  findAll,
  findControls,
  findFields,
  isWholeDump,
  meanBrightness,
  meets,
  parseHierarchy,
  screenWords,
  type ControlState,
  type Expected,
  type Matcher,
  type UiNode,
} from './screen';

const POLL_MS = 300;
/** A change of screen takes a second or two. The rest is room for a computer that is busy with other work. */
const DEFAULT_WAIT_MS = 30_000;
/** Long enough for a screen to open if it were going to: one that does opens within a second or two. */
const DEFAULT_WATCH_MS = 6_000;
const DUMP_ATTEMPTS = 5;
/**
 * While an app starts, and between two windows, Android has no screen to hand over for a moment.
 * A screen that cannot be read for this long is a real problem.
 */
const DUMP_PATIENCE_MS = 30_000;
/**
 * Reading the screen takes a second or two, and up to twelve while something on it keeps moving.
 * A look that takes longer is stuck on its way through adb, and asking again is quicker than waiting.
 */
const DUMP_TIMEOUT_MS = 20_000;
/** A screenshot takes less than a second. */
const PICTURE_TIMEOUT_MS = 20_000;
/** Where the app keeps its diary. Next to the database SQLite keeps a log of the latest changes, whose name starts the same. */
const DATABASE_FOLDER = 'files/SQLite';
const DATABASE_FILE = 'platewise.db';
const ANIMATION_SETTINGS = ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'] as const;
const KEY = { back: 4, delete: 67, moveEnd: 123 } as const;

export interface WaitOptions {
  timeoutMs?: number;
}

export interface TapOptions extends WaitOptions {
  /** Which match to tap when several are on the screen: 0 is the first, -1 the last. */
  index?: number;
}

interface Size {
  width: number;
  height: number;
}

type Restore = () => Promise<unknown>;

function fileSafe(name: string): string {
  return name.replace(/[^a-z0-9-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'screen';
}

/**
 * Drives the installed app the way a person does: it reads what is on the screen through the
 * accessibility tree and taps, types and swipes through adb. Nothing is installed on the device.
 */
export class Device {
  private readonly restores: Restore[] = [];
  /** What the last look at the screen read, as the device printed it. Saved next to the screenshot when a step fails. */
  private lastDump = '';

  private constructor(
    readonly config: DeviceTestConfig,
    private readonly adb: Adb,
    private readonly size: Size,
  ) {}

  /** Connects, checks that the app and the local servers are there, and quietens animations. */
  static async open(config: DeviceTestConfig = readConfig()): Promise<Device> {
    const adb = await Adb.connect();
    await checkEnvironment(config, adb);
    const match = /(\d+)x(\d+)\s*$/.exec((await adb.shell('wm size')).trim());
    if (!match) throw new Error('Could not read the screen size of the device.');
    const device = new Device(config, adb, { width: Number(match[1]), height: Number(match[2]) });
    await device.prepare();
    return device;
  }

  /** Puts back every device setting that `open` or a test changed. */
  async close(): Promise<void> {
    for (const restore of this.restores.reverse()) {
      await restore().catch(() => undefined);
    }
    this.restores.length = 0;
  }

  // The app

  /** Stops the app and wipes everything it stored, as on a fresh install. */
  async clearAppData(): Promise<void> {
    await this.adb.shell(`am force-stop ${this.config.appId}`);
    const result = await this.adb.shell(`pm clear ${this.config.appId}`);
    if (!result.includes('Success')) throw new Error(`Could not clear the app data: ${result.trim()}`);
  }

  async grantPermission(permission: string): Promise<void> {
    await this.adb.shell(`pm grant ${this.config.appId} ${permission}`);
  }

  async launch(): Promise<void> {
    // A connection to the device that dropped since the last start took the way to the local servers with it.
    await this.forwardLocalPorts();
    const url = launchUrl(this.config);
    const command = url
      ? `am start -W -a android.intent.action.VIEW -d ${quoteForDevice(url)} ${this.config.appId}`
      : `monkey -p ${this.config.appId} -c android.intent.category.LAUNCHER 1`;
    await this.adb.shell(command);
  }

  /** Follows a link into the app, such as "add" for the screen at /add, the way a link from outside the app does. */
  async openLink(route: string): Promise<void> {
    const url = `${this.config.scheme}:///${route.replace(/^\/+/, '')}`;
    await this.adb.shell(`am start -W -a android.intent.action.VIEW -d ${quoteForDevice(url)} ${this.config.appId}`);
  }

  async stop(): Promise<void> {
    await this.adb.shell(`am force-stop ${this.config.appId}`);
  }

  /** Stops and opens the app again, keeping what it stored. */
  async relaunch(): Promise<void> {
    await this.stop();
    await this.launch();
  }

  /**
   * Whether these words are anywhere in the files the app keeps its diary in, also in parts that the database has let go
   * of and not written over yet. Android shows nobody the files of a release build, and the answer is then undefined.
   */
  async isStored(words: string): Promise<boolean | undefined> {
    const asTheApp = `run-as ${this.config.appId}`;
    const listing = await this.adb.shell(`${asTheApp} ls ${DATABASE_FOLDER} 2>&1 || true`);
    if (/not debuggable/.test(listing)) return undefined;
    const files = listing.split(/\s+/).filter((name) => name.startsWith(DATABASE_FILE));
    if (files.length === 0) throw new Error(`The database of the app was not found. The device says: ${listing.trim().slice(0, 200)}`);
    for (const file of files) {
      const content = await this.adb.execOut(`${asTheApp} cat ${quoteForDevice(`${DATABASE_FOLDER}/${file}`)}`);
      if (content.includes(words)) return true;
    }
    return false;
  }

  // Reading the screen

  /**
   * Everything on the screen right now. Asks again when there is no answer, half an answer or no
   * screen to read: on a busy computer adb stalls now and then, a starting app has no window for a
   * moment, and neither must pass for an empty screen. Gives up after several tries that took a while.
   */
  async nodes(): Promise<UiNode[]> {
    const started = Date.now();
    let problem = '';
    let attempts = 0;
    for (;;) {
      attempts += 1;
      try {
        const dump = (await this.adb.execOut('uiautomator dump /dev/tty', { timeoutMs: DUMP_TIMEOUT_MS })).toString('utf8');
        if (isWholeDump(dump)) {
          this.lastDump = dump;
          const nodes = parseHierarchy(dump);
          if (!(await this.dismissSystemDialog(nodes))) return nodes;
          problem = 'the system said that an app is not responding';
        } else {
          problem = dump.trim().slice(0, 200) || 'the device printed nothing';
        }
      } catch (error) {
        problem = String(error).slice(0, 300);
        // A look that failed is the usual sign of a connection that dropped, and that takes the way to the local servers with it.
        await this.forwardLocalPorts().catch(() => undefined);
      }
      if (attempts >= DUMP_ATTEMPTS && Date.now() - started >= DUMP_PATIENCE_MS) break;
      await sleep(POLL_MS);
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    throw new Error(`Could not read the screen of ${this.adb.serial} in ${attempts} tries over ${seconds} s: ${problem}`);
  }

  async findAll(matcher: Matcher): Promise<UiNode[]> {
    return findAll(await this.nodes(), matcher);
  }

  async has(matcher: Matcher): Promise<boolean> {
    return (await this.findAll(matcher)).length > 0;
  }

  /** Every text and label on the screen right now, from top to bottom. */
  async words(): Promise<string[]> {
    return screenWords(await this.nodes());
  }

  /** Waits until something matching is on the screen and returns it. */
  waitFor(matcher: Matcher, options: TapOptions = {}): Promise<UiNode> {
    return this.waitForScreen(`${String(matcher)} did not appear.`, (nodes) => findAll(nodes, matcher).at(options.index ?? 0), options);
  }

  /**
   * Waits until the screen is everything listed at the same time: words that are on it, controls
   * in a certain state (`control`), things that are gone (`absent`). One look at the screen checks
   * them all, and a failure names the ones that did not come true.
   */
  async waitForAll(expected: readonly Expected[], options: WaitOptions = {}): Promise<void> {
    const unmet = (nodes: UiNode[]): Expected[] => expected.filter((one) => !meets(nodes, one));
    await this.waitForScreen(
      (nodes) => `The screen was expected to show ${unmet(nodes).map(describeExpected).join('; ')}.`,
      (nodes) => unmet(nodes).length === 0,
      options,
    );
  }

  /** Waits for the text field with this label. */
  waitForField(label: string, options: WaitOptions = {}): Promise<UiNode> {
    return this.waitForScreen(`The field "${label}" did not appear.`, (nodes) => findFields(nodes, label)[0], options);
  }

  /**
   * Waits for the button, switch, tab or choice with this accessibility label, and for it to be in
   * the given state: `{ checked: true }` for a switch that is on, `{ enabled: false }` for a button
   * that cannot be pressed yet.
   */
  waitForControl(label: Matcher, state: ControlState = {}, options: WaitOptions = {}): Promise<UiNode> {
    const problem = `The screen was expected to show ${describeExpected(control(label, state))}.`;
    return this.waitForScreen(problem, (nodes) => findControls(nodes, label, state)[0], options);
  }

  /**
   * Watches the screen for a while and fails as soon as it is no longer everything listed. This is
   * for what must not happen, such as a screen that must not open: waiting for it would prove nothing.
   */
  async staysAs(expected: readonly Expected[], watchMs = DEFAULT_WATCH_MS): Promise<void> {
    const until = Date.now() + watchMs;
    do {
      const nodes = await this.nodes();
      const unmet = expected.filter((one) => !meets(nodes, one));
      if (unmet.length > 0) {
        throw await this.failure(`The screen was expected to keep showing ${unmet.map(describeExpected).join('; ')}.`, nodes);
      }
    } while (Date.now() < until);
  }

  async waitUntilGone(matcher: Matcher, options: WaitOptions = {}): Promise<void> {
    const deadline = Date.now() + (options.timeoutMs ?? DEFAULT_WAIT_MS);
    for (;;) {
      if (!(await this.has(matcher))) return;
      if (Date.now() >= deadline) break;
      await sleep(POLL_MS);
    }
    const picture = await this.screenshot(`still-there-${fileSafe(String(matcher))}`).catch(() => undefined);
    throw new Error(`${String(matcher)} is still on the screen.` + (picture ? ` Screenshot: ${picture}` : ''));
  }

  /** Reads the screen until `pick` finds what it is after. `problem` is the sentence to fail with when it never does. */
  private async waitForScreen<Found>(
    problem: string | ((nodes: UiNode[]) => string),
    pick: (nodes: UiNode[]) => Found | undefined | false,
    options: WaitOptions,
  ): Promise<Found> {
    const deadline = Date.now() + (options.timeoutMs ?? DEFAULT_WAIT_MS);
    let nodes: UiNode[] = [];
    for (;;) {
      nodes = await this.nodes();
      const found = pick(nodes);
      if (found !== undefined && found !== false) return found;
      if (Date.now() >= deadline) break;
      await sleep(POLL_MS);
    }
    throw await this.failure(typeof problem === 'string' ? problem : problem(nodes), nodes);
  }

  /**
   * What a failed step reports: the sentence that says what was expected, the words that are on the
   * screen instead, and where a picture of the screen and everything that was read from it are kept.
   */
  private async failure(sentence: string, nodes: readonly UiNode[]): Promise<Error> {
    const name = `failed-${fileSafe(sentence)}`;
    const picture = await this.screenshot(name).catch(() => undefined);
    const dump = await this.saveDump(name).catch(() => undefined);
    const kept = [picture ? ` Screenshot: ${picture}` : '', dump ? ` Dump: ${dump}` : ''].join('');
    return new Error(`${sentence} On the screen: ${describeScreen(nodes)}.${kept}`);
  }

  /** Saves what the last look at the screen read, every node with its text, label, state and place. */
  private async saveDump(name: string): Promise<string | undefined> {
    if (!this.lastDump) return undefined;
    await mkdir(this.config.artifactsDir, { recursive: true });
    const file = path.join(this.config.artifactsDir, `${fileSafe(name)}.xml`);
    await writeFile(file, this.lastDump);
    return file;
  }

  // Acting

  /**
   * Taps a match once it is enabled: a button that is still switched off would swallow the tap.
   * The words on such a button count as switched off too.
   */
  async tap(matcher: Matcher, options: TapOptions = {}): Promise<void> {
    const node = await this.waitForScreen(
      `${String(matcher)} did not appear, or stayed switched off.`,
      (nodes) => findAll(nodes, matcher).filter((candidate) => candidate.enabled).at(options.index ?? 0),
      options,
    );
    const { x, y } = centre(node.bounds);
    await this.tapAt(x, y);
  }

  async tapAt(x: number, y: number): Promise<void> {
    await this.adb.shell(`input tap ${x} ${y}`);
  }

  /** Types into the focused field. Only plain ASCII: `adb shell input` cannot send anything else. */
  async type(text: string): Promise<void> {
    if (!/^[\x20-\x7e]*$/.test(text) || text.includes('%')) {
      throw new Error(`Cannot type ${JSON.stringify(text)}: only plain ASCII without "%" can be sent.`);
    }
    if (text.length === 0) return;
    await this.adb.shell(`input text ${quoteForDevice(text.replaceAll(' ', '%s'))}`);
  }

  /** Empties the focused field. */
  async clearField(longestExpected = 40): Promise<void> {
    const deletes = Array.from({ length: longestExpected }, () => KEY.delete).join(' ');
    await this.adb.shell(`input keyevent ${KEY.moveEnd} ${deletes}`);
  }

  /**
   * Taps the field with this label, removes what is in it, types the new text and waits until the
   * field shows it. Keys arrive faster than anyone types, and a field that lost one of them is
   * better found here than three screens later in a total that is off.
   */
  async fill(label: string, text: string, options: WaitOptions = {}): Promise<void> {
    const { x, y } = centre((await this.waitForField(label, options)).bounds);
    await this.tapAt(x, y);
    await this.clearField();
    await this.type(text);
    await this.waitForScreen(
      (nodes) => `The field "${label}" was sent ${JSON.stringify(text)} and holds ${JSON.stringify(findFields(nodes, label)[0]?.text)}.`,
      (nodes) => findFields(nodes, label).find((field) => field.text === text),
      options,
    );
  }

  /**
   * Types over what the field with this label holds, the way a person corrects a number: the tap selects all of it, the
   * first character replaces it, and each further one follows once the field shows those before it. `fill` empties the
   * field and sends everything at once, so it would not notice a field that lets go of what was just typed.
   */
  async typeOver(label: string, text: string, options: WaitOptions = {}): Promise<void> {
    const { x, y } = centre((await this.waitForField(label, options)).bounds);
    await this.tapAt(x, y);
    await this.waitForScreen(
      `The field "${label}" was tapped and is not the one being typed into.`,
      (nodes) => findFields(nodes, label).find((field) => field.focused),
      options,
    );
    for (let length = 1; length <= text.length; length += 1) {
      const typed = text.slice(0, length);
      await this.type(text.charAt(length - 1));
      await this.waitForScreen(
        (nodes) =>
          `The field "${label}" was sent ${JSON.stringify(typed)}, one character after the other, and holds ${JSON.stringify(findFields(nodes, label)[0]?.text)}.`,
        (nodes) => findFields(nodes, label).find((field) => field.text === typed),
        options,
      );
    }
  }

  /** What the field with this label holds. An empty field reports its placeholder. */
  async fieldText(label: string, options: WaitOptions = {}): Promise<string> {
    return (await this.waitForField(label, options)).text;
  }

  async back(): Promise<void> {
    await this.adb.shell(`input keyevent ${KEY.back}`);
  }

  async hideKeyboard(): Promise<void> {
    // The whole report is megabytes long, so the device filters it.
    const shown = await this.adb.shell('dumpsys input_method | grep mInputShown=true || true');
    if (shown.includes('mInputShown=true')) await this.back();
  }

  /**
   * Scrolls down (or up) until a match sits clear of the top and bottom of the screen. At the end
   * of the page a match is taken where it is, since it cannot move any further.
   */
  async scrollTo(matcher: Matcher, options: { direction?: 'down' | 'up'; maxSwipes?: number } = {}): Promise<UiNode> {
    const { width, height } = this.size;
    const maxSwipes = options.maxSwipes ?? 12;
    let nodes: UiNode[] = [];
    let before = '';
    for (let swipes = 0; swipes <= maxSwipes; swipes += 1) {
      nodes = await this.nodes();
      const found = findAll(nodes, matcher);
      const placed = found.find((node) => {
        const y = centre(node.bounds).y;
        return y > height * 0.14 && y < height * 0.8;
      });
      if (placed) return placed;
      const picture = JSON.stringify(nodes.map((node) => [node.text, node.label, node.bounds]));
      if (found[0] && picture === before) return found[0];
      before = picture;
      const [from, to] = options.direction === 'up' ? [0.4, 0.66] : [0.66, 0.4];
      const x = Math.round(width / 2);
      await this.adb.shell(`input swipe ${x} ${Math.round(height * from)} ${x} ${Math.round(height * to)} 500`);
      await sleep(POLL_MS);
    }
    const file = await this.screenshot(`not-found-${fileSafe(String(matcher))}`).catch(() => undefined);
    throw new Error(
      `${String(matcher)} was not found by scrolling. On the screen: ${describeScreen(nodes)}.` + (file ? ` Screenshot: ${file}` : ''),
    );
  }

  /** Scrolls to a match and taps it. */
  async scrollAndTap(matcher: Matcher, options: { direction?: 'down' | 'up'; maxSwipes?: number } = {}): Promise<void> {
    const { x, y } = centre((await this.scrollTo(matcher, options)).bounds);
    await this.tapAt(x, y);
  }

  // The device

  /** Switches the system between light and dark. The setting is put back by `close`. */
  async setDarkMode(dark: boolean): Promise<void> {
    await this.adb.shell(`cmd uimode night ${dark ? 'yes' : 'no'}`);
  }

  /** How light the screen is on average, from 0 (black) to 1 (white). This is what tells the dark theme from the light one. */
  async brightness(): Promise<number> {
    return meanBrightness(await this.capture('screencap'));
  }

  /** Saves a picture of the screen and returns where it is. */
  async screenshot(name: string): Promise<string> {
    const png = await this.capture('screencap -p');
    await mkdir(this.config.artifactsDir, { recursive: true });
    const file = path.join(this.config.artifactsDir, `${fileSafe(name)}.png`);
    await writeFile(file, png);
    return file;
  }

  /** Takes a picture of the screen, a second time if the first does not arrive. Looking changes nothing, so asking twice is safe. */
  private async capture(command: 'screencap' | 'screencap -p'): Promise<Buffer> {
    try {
      return await this.adb.execOut(command, { timeoutMs: PICTURE_TIMEOUT_MS });
    } catch {
      return this.adb.execOut(command, { timeoutMs: PICTURE_TIMEOUT_MS });
    }
  }

  // Setting up

  private async prepare(): Promise<void> {
    // Only what was not there before is taken away again at the end.
    for (const spec of await this.forwardLocalPorts()) {
      this.restores.push(() => this.adb.run(['reverse', '--remove', spec]));
    }
    await this.rememberNightMode();
    for (const name of ANIMATION_SETTINGS) {
      const before = (await this.adb.shell(`settings get global ${name}`)).trim();
      await this.adb.shell(`settings put global ${name} 0`);
      this.restores.push(() =>
        this.adb.shell(before === 'null' || before === '' ? `settings delete global ${name}` : `settings put global ${name} ${before}`),
      );
    }
  }

  /** Lets the device reach Metro and the API on this computer, and returns the ways it had to open for that. */
  private async forwardLocalPorts(): Promise<string[]> {
    const urls = this.config.build === 'dev' ? [this.config.metroUrl, this.config.apiUrl] : [this.config.apiUrl];
    const existing = (await this.adb.run(['reverse', '--list'])).toString('utf8');
    const opened: string[] = [];
    for (const port of new Set(urls.map(localPort))) {
      const spec = `tcp:${port}`;
      if (existing.includes(`${spec} ${spec}`)) continue;
      await this.adb.run(['reverse', spec, spec]);
      opened.push(spec);
    }
    return opened;
  }

  private async rememberNightMode(): Promise<void> {
    const match = /Night mode: (\w+)/.exec(await this.adb.shell('cmd uimode night'));
    const before = match?.[1];
    if (before === 'yes' || before === 'no' || before === 'auto') {
      this.restores.push(() => this.adb.shell(`cmd uimode night ${before}`));
    }
  }

  /** A slow emulator sometimes says an app is not responding. Asks it to wait and reports that it did. */
  private async dismissSystemDialog(nodes: readonly UiNode[]): Promise<boolean> {
    if (findAll(nodes, /isn.t responding/).length === 0) return false;
    const wait = findAll(nodes, 'Wait')[0];
    if (!wait) return false;
    const { x, y } = centre(wait.bounds);
    await this.tapAt(x, y);
    return true;
  }
}
