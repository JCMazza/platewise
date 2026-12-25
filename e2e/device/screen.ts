/** What is on the screen, read from the accessibility tree that `uiautomator dump` prints. */

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface UiNode {
  /** The text shown, for example of a label or a text field. */
  text: string;
  /** The accessibility label (Android calls it the content description). */
  label: string;
  className: string;
  bounds: Bounds;
  clickable: boolean;
  /** False when the node, or anything it sits in, is switched off: the words on a disabled button are disabled too. */
  enabled: boolean;
  checked: boolean;
  selected: boolean;
  focused: boolean;
  scrollable: boolean;
}

/** A string must equal the text or the label; a pattern must match one of them. */
export type Matcher = string | RegExp;

/** What a button, a switch, a tab or a choice is like right now. A property that is left out is not looked at. */
export interface ControlState {
  enabled?: boolean;
  checked?: boolean;
  selected?: boolean;
}

/**
 * One thing a screen is expected to show: words anywhere on it, a control in a certain state, or
 * the absence of something. Several of them describe a screen, see `control` and `absent`.
 */
export type Expected = Matcher | { control: Matcher; state: ControlState } | { absent: Matcher };

/** The control with this accessibility label, in this state: `control('Hide numbers', { checked: true })`. */
export function control(label: Matcher, state: ControlState = {}): Expected {
  return { control: label, state };
}

/** Nothing with this text or label. */
export function absent(matcher: Matcher): Expected {
  return { absent: matcher };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

export function decodeXml(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X')) return String.fromCodePoint(Number.parseInt(name.slice(2), 16));
    if (name.startsWith('#')) return String.fromCodePoint(Number.parseInt(name.slice(1), 10));
    return ENTITIES[name] ?? whole;
  });
}

/**
 * The app keeps a number and its unit on one line with a space that does not break. Nobody sees or hears
 * a difference to any other space, and a test that spelled it out would be hard to read.
 */
function withPlainSpaces(value: string): string {
  return value.replaceAll('\u00a0', ' ');
}

function parseBounds(value: string | undefined): Bounds | undefined {
  const match = /^\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]$/.exec(value ?? '');
  if (!match) return undefined;
  const [left, top, right, bottom] = match.slice(1).map(Number) as [number, number, number, number];
  return { left, top, right, bottom };
}

/**
 * Whether this is all of what `uiautomator dump` prints for a screen. The start of a dump, cut off on
 * its way from the device, still lists the outermost nodes and would read as a screen with nothing on it.
 */
export function isWholeDump(output: string): boolean {
  return output.includes('<hierarchy') && output.includes('</hierarchy>');
}

/** Lists every node of a `uiautomator dump`, in the order the screen reads them. */
export function parseHierarchy(xml: string): UiNode[] {
  const nodes: UiNode[] = [];
  // Whether each node that is still open is enabled, the outermost first.
  const around: boolean[] = [];
  for (const tag of xml.matchAll(/<node\b([^>]*)>|<\/node>/g)) {
    const inside = tag[1];
    if (inside === undefined) {
      around.pop();
      continue;
    }
    const attributes = new Map<string, string>();
    for (const attribute of inside.matchAll(/([\w:-]+)="([^"]*)"/g)) {
      attributes.set(attribute[1] as string, withPlainSpaces(decodeXml(attribute[2] as string)));
    }
    const flag = (name: string): boolean => attributes.get(name) === 'true';
    const enabled = flag('enabled') && (around.at(-1) ?? true);
    // A node with others inside it stays open until its closing tag.
    if (!inside.trimEnd().endsWith('/')) around.push(enabled);
    const bounds = parseBounds(attributes.get('bounds'));
    if (!bounds) continue;
    nodes.push({
      text: attributes.get('text') ?? '',
      label: attributes.get('content-desc') ?? '',
      className: attributes.get('class') ?? '',
      bounds,
      clickable: flag('clickable'),
      enabled,
      checked: flag('checked'),
      selected: flag('selected'),
      focused: flag('focused'),
      scrollable: flag('scrollable'),
    });
  }
  return nodes;
}

export function isVisible(node: UiNode): boolean {
  return node.bounds.right > node.bounds.left && node.bounds.bottom > node.bounds.top;
}

function wordMatches(word: string, matcher: Matcher): boolean {
  if (typeof matcher === 'string') return word === matcher;
  // A pattern with the global flag remembers where it stopped; start from the beginning each time.
  matcher.lastIndex = 0;
  return matcher.test(word);
}

export function matches(node: UiNode, matcher: Matcher): boolean {
  return wordMatches(node.text, matcher) || wordMatches(node.label, matcher);
}

export function findAll(nodes: readonly UiNode[], matcher: Matcher): UiNode[] {
  return nodes.filter((node) => isVisible(node) && matches(node, matcher));
}

/**
 * Text fields with this accessibility label. A field shows its label as text right above it, so
 * looking for the label alone would find both.
 */
export function findFields(nodes: readonly UiNode[], label: string): UiNode[] {
  return nodes.filter((node) => isVisible(node) && node.className.endsWith('EditText') && node.label === label);
}

/**
 * Buttons, switches, tabs and choices with this accessibility label, and in this state if one is
 * given. The words inside a control are nodes of their own: they have the same text, but they are
 * never checked or selected, so only the label says what state the control is in.
 */
export function findControls(nodes: readonly UiNode[], label: Matcher, state: ControlState = {}): UiNode[] {
  const fits = (node: UiNode): boolean =>
    (state.enabled === undefined || node.enabled === state.enabled) &&
    (state.checked === undefined || node.checked === state.checked) &&
    (state.selected === undefined || node.selected === state.selected);
  return nodes.filter((node) => isVisible(node) && wordMatches(node.label, label) && fits(node));
}

/** A state in words, for the message of a failed step: "checked", "not enabled". */
export function describeState(state: ControlState): string {
  const words = (['enabled', 'checked', 'selected'] as const).flatMap((name) => {
    const wanted = state[name];
    return wanted === undefined ? [] : [wanted ? name : `not ${name}`];
  });
  return words.join(' and ');
}

function isMatcher(expected: Expected): expected is Matcher {
  return typeof expected === 'string' || expected instanceof RegExp;
}

/** Whether the screen is as expected in this one respect. */
export function meets(nodes: readonly UiNode[], expected: Expected): boolean {
  if (isMatcher(expected)) return findAll(nodes, expected).length > 0;
  if ('absent' in expected) return findAll(nodes, expected.absent).length === 0;
  return findControls(nodes, expected.control, expected.state).length > 0;
}

/** An expectation in words, for the message of a failed step. */
export function describeExpected(expected: Expected): string {
  if (isMatcher(expected)) return String(expected);
  if ('absent' in expected) return `nothing that says ${String(expected.absent)}`;
  const state = describeState(expected.state);
  return `the control ${String(expected.control)}${state ? `, ${state}` : ''}`;
}

export function centre(bounds: Bounds): { x: number; y: number } {
  return { x: Math.round((bounds.left + bounds.right) / 2), y: Math.round((bounds.top + bounds.bottom) / 2) };
}

/** Every text and label on the screen, from top to bottom. A control that only repeats the words inside it adds nothing. */
export function screenWords(nodes: readonly UiNode[]): string[] {
  const words = nodes
    .filter(isVisible)
    .map((node) => node.text || node.label)
    .filter((word) => word.trim().length > 0);
  return [...new Set(words)];
}

/** The words on the screen, for the message of a failed step. */
export function describeScreen(nodes: readonly UiNode[], limit = 60): string {
  const words = screenWords(nodes);
  const shown = words.slice(0, limit).map((word) => JSON.stringify(word));
  return shown.join(', ') + (words.length > limit ? `, and ${words.length - limit} more` : '');
}

/** Rows and columns between two pixels that are looked at. A phone screen then gives some 18,000 of them. */
const SAMPLE_EVERY = 12;
const BYTES_PER_PIXEL = 4;

/**
 * How light a screen is on average, from 0 (black) to 1 (white). Reads what `screencap` prints
 * without `-p`: the width and the height, one or two more numbers, then red, green, blue and alpha
 * of every pixel.
 */
export function meanBrightness(raw: Buffer): number {
  const width = raw.length >= 8 ? raw.readUInt32LE(0) : 0;
  const height = raw.length >= 8 ? raw.readUInt32LE(4) : 0;
  const start = raw.length - width * height * BYTES_PER_PIXEL;
  if (width === 0 || height === 0 || (start !== 12 && start !== 16)) {
    throw new Error(`This is not a raw screenshot: ${raw.length} bytes for ${width} x ${height} pixels.`);
  }
  let sum = 0;
  let count = 0;
  for (let y = 0; y < height; y += SAMPLE_EVERY) {
    for (let x = 0; x < width; x += SAMPLE_EVERY) {
      const at = start + (y * width + x) * BYTES_PER_PIXEL;
      // How bright the eye finds red, green and blue (Rec. 709), in ten-thousandths so that white comes out as exactly 1.
      sum += 2126 * raw.readUInt8(at) + 7152 * raw.readUInt8(at + 1) + 722 * raw.readUInt8(at + 2);
      count += 1;
    }
  }
  return sum / count / (10_000 * 255);
}
