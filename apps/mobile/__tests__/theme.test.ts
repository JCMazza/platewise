import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderHook } from '@testing-library/react-native';
import { useColorScheme } from 'react-native';
import { RESTING_OPACITY } from '@/features/trends/bar-chart';
import { FONT_FILES } from '@/ui/fonts';
import { cameraColors, fonts, palettes, useColors, useShadows, type Colors } from '@/ui/theme';
import { drawnShadows } from './support/drawn-shadows';

/** WCAG 2.2, success criterion 1.4.3: what text needs against its background. */
const TEXT = 4.5;
/** Large type, and the parts of a graphic that carry meaning (1.4.3 and 1.4.11). */
const GRAPHIC = 3;

/** Relative luminance as WCAG defines it. */
function luminance(colour: string): number {
  // A colour with transparency has no contrast of its own: that depends on what shows through it.
  if (!/^#[0-9a-f]{6}$/i.test(colour)) throw new Error(`${colour} is not an opaque #RRGGBB colour`);
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(colour.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(one: string, other: string): number {
  const [darker, lighter] = [luminance(one), luminance(other)].sort((a, b) => a - b) as [number, number];
  return (lighter + 0.05) / (darker + 0.05);
}

type Role = keyof Colors;
type Pair<Name> = readonly [foreground: Name, background: Name, minimum: number];

/**
 * Every foreground with each background it is put on. `border`, the translucent `heroTrack` and the `scrim` behind a
 * dialog are decoration and have no row.
 */
const PAIRS: Pair<Role>[] = [
  ['text', 'background', TEXT],
  ['text', 'surface', TEXT],
  ['text', 'sunken', TEXT],
  ['text', 'primarySoft', TEXT],
  // The message of a notice about a failure.
  ['text', 'dangerSoft', TEXT],
  // On these three also the label of a button that is switched off: on its own quiet fill, which is `sunken`, or
  // straight on the page or a card when the button has no fill.
  ['textMuted', 'background', TEXT],
  ['textMuted', 'surface', TEXT],
  ['textMuted', 'sunken', TEXT],
  ['textMuted', 'primarySoft', TEXT],
  ['primary', 'background', TEXT],
  // On these two also the edge of the tab you are on: the bar around it and its own soft fill.
  ['primary', 'surface', TEXT],
  ['primary', 'primarySoft', TEXT],
  ['onPrimary', 'primary', TEXT],
  ['danger', 'background', TEXT],
  ['danger', 'surface', TEXT],
  ['danger', 'dangerSoft', TEXT],
  // The button that removes something for good.
  ['onPrimary', 'danger', TEXT],
  // The edge of a text field: on the page, on a card, and around its own fill, which is that of a card. On `surface` and
  // `sunken` also the edge of the chosen option of a segmented control: its own fill and the track around it.
  ['outline', 'background', GRAPHIC],
  ['outline', 'surface', GRAPHIC],
  ['outline', 'sunken', GRAPHIC],
  // A switch, off and on: its thumb on its track, and the track on the card it lies on. The track of one that is off has
  // the colour of the edge above.
  ['switchThumb', 'outline', GRAPHIC],
  ['switchThumb', 'switchOn', GRAPHIC],
  ['switchOn', 'surface', GRAPHIC],
  ['onHero', 'hero', TEXT],
  ['onHero', 'heroEnd', TEXT],
  ['onHeroMuted', 'hero', TEXT],
  ['onHeroMuted', 'heroEnd', TEXT],
  ['heroAccent', 'hero', GRAPHIC],
  ['heroAccent', 'heroEnd', GRAPHIC],
  ['primary', 'sunken', GRAPHIC],
  // The bars of the macros. Where a bar ends, it meets its track; a full bar meets the card around it.
  ['protein', 'sunken', GRAPHIC],
  ['carbs', 'sunken', GRAPHIC],
  ['fat', 'sunken', GRAPHIC],
  ['protein', 'surface', GRAPHIC],
  ['carbs', 'surface', GRAPHIC],
  ['fat', 'surface', GRAPHIC],
];

const CAMERA_PAIRS: Pair<keyof typeof cameraColors>[] = [
  ['text', 'background', TEXT],
  ['text', 'field', TEXT],
  ['textMuted', 'background', TEXT],
  ['textMuted', 'field', TEXT],
  ['outline', 'background', GRAPHIC],
  ['outline', 'field', GRAPHIC],
];

/** The title carries the colour values, so a failure names what to change without a look at theme.ts. */
function rowsOf<Name extends string>(set: string, colours: Record<Name, string>, pairs: readonly Pair<Name>[]) {
  return pairs.map(([foreground, background, minimum]) => ({
    key: `${set}: ${foreground} on ${background}`,
    title: `${set}: ${foreground} ${colours[foreground]} on ${background} ${colours[background]}`,
    ink: colours[foreground],
    paper: colours[background],
    minimum,
  }));
}

const ROWS = [...rowsOf('light', palettes.light, PAIRS), ...rowsOf('dark', palettes.dark, PAIRS), ...rowsOf('camera', cameraColors, CAMERA_PAIRS)];

/**
 * Pairs that miss their minimum, by the key of their row. The assertion is not weakened: such a row runs as a test
 * that is expected to fail, so Jest objects as soon as the colour is fixed. Then its entry goes. There are none today.
 */
const KNOWN_GAPS: string[] = [];

describe('the contrast measure', () => {
  // The ends of the scale, and the two greys on either side of 4.5:1 on white that contrast checkers are tested with.
  it.each([
    ['#000000', '#FFFFFF', 21],
    ['#FFFFFF', '#FFFFFF', 1],
    ['#777777', '#FFFFFF', 4.48],
    ['#767676', '#FFFFFF', 4.54],
  ])('puts %s and %s at %d:1, whichever of them is on top', (one, other, ratio) => {
    expect(contrast(one, other)).toBeCloseTo(ratio, 2);
    expect(contrast(other, one)).toBeCloseTo(ratio, 2);
  });

  it('does not measure a colour with transparency', () => {
    expect(() => contrast(palettes.light.heroTrack, palettes.light.hero)).toThrow('not an opaque');
  });
});

describe('colour contrast', () => {
  const reachesItsMinimum = ({ ink, paper, minimum }: (typeof ROWS)[number]) => {
    expect(contrast(ink, paper)).toBeGreaterThanOrEqual(minimum);
  };
  const gaps = ROWS.filter(({ key }) => KNOWN_GAPS.includes(key));

  it.each(ROWS.filter((row) => !gaps.includes(row)))('$title reaches $minimum:1', reachesItsMinimum);

  if (gaps.length > 0) it.failing.each(gaps)('$title reaches $minimum:1', reachesItsMinimum);

  it('lists as known gaps only pairs that are measured', () => {
    expect(gaps.map(({ key }) => key)).toEqual(KNOWN_GAPS);
  });
});

/** What a colour looks like at an opacity over an opaque one. */
function over(colour: string, opacity: number, below: string): string {
  const mix = (start: number) => {
    const [top, bottom] = [colour, below].map((hex) => Number.parseInt(hex.slice(start, start + 2), 16)) as [number, number];
    return Math.round(top * opacity + bottom * (1 - opacity))
      .toString(16)
      .padStart(2, '0');
  };
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

describe('a switch', () => {
  // A dark thumb can stand out from its track just as well, but on a light green track it looks like a hole.
  it.each(['light', 'dark'] as const)('has a thumb that is lighter than its track, off and on, in the %s', (mode) => {
    const { switchThumb, outline, switchOn } = palettes[mode];
    for (const track of [outline, switchOn]) expect(luminance(switchThumb)).toBeGreaterThan(luminance(track));
  });
});

describe('the bars of the trend chart', () => {
  // The days that are not selected are drawn lighter. They still have to stand out from the card they are on.
  it.each(['light', 'dark'] as const)('stand out from the card in %s while they are not selected', (mode) => {
    const { primary, surface } = palettes[mode];
    expect(contrast(over(primary, RESTING_OPACITY, surface), surface)).toBeGreaterThanOrEqual(GRAPHIC);
  });
});

describe('colour tokens', () => {
  it('have the same roles in light and in dark', () => {
    expect(Object.keys(palettes.dark).sort()).toEqual(Object.keys(palettes.light).sort());
  });

  it.each([
    ['light palette', palettes.light],
    ['dark palette', palettes.dark],
    ['camera colours', cameraColors],
  ])('are all written as #RRGGBB or #RRGGBBAA in the %s', (_name, colours) => {
    expect(Object.entries(colours).filter(([, colour]) => !/^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(colour))).toEqual([]);
  });
});

describe('the fonts', () => {
  const source = resolve(__dirname, '../src');
  /** The names that the code of the app reads from `fonts`, as in `fonts.regular`. */
  const namesRead = new Set(
    readdirSync(source, { recursive: true, encoding: 'utf8' })
      .filter((file) => /\.tsx?$/.test(file))
      .flatMap((file) => [...readFileSync(resolve(source, file), 'utf8').matchAll(/\bfonts\.(\w+)/g)].map(([, name]) => name)),
  );

  // The app waits for the file of every font before it shows its first screen. One that nothing is written in only costs time.
  it('are all written in somewhere in the app', () => {
    expect(Object.keys(fonts).filter((name) => !namesRead.has(name))).toEqual([]);
  });

  it('have a file each, and no file is loaded for anything else', () => {
    expect(Object.keys(FONT_FILES).sort()).toEqual(Object.values(fonts).sort());
  });
});

describe('the palette in use', () => {
  afterEach(() => {
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  it.each(['light', 'dark'] as const)('is the %s one when the phone is set to it', async (scheme) => {
    jest.mocked(useColorScheme).mockReturnValue(scheme);
    const { result } = await renderHook(() => useColors());
    expect(result.current).toBe(palettes[scheme]);
  });

  it('is the light one when the phone does not say', async () => {
    jest.mocked(useColorScheme).mockReturnValue(null);
    const { result } = await renderHook(() => useColors());
    expect(result.current).toBe(palettes.light);
  });

  it('comes with shadows on light backgrounds only, as they do not show on dark ones', async () => {
    const light = await renderHook(() => useShadows());
    // Two each: a tight one that marks the edge, and a wide soft one that lifts the card off the page.
    for (const { boxShadow } of Object.values(light.result.current)) {
      const [edge, lift, ...others] = drawnShadows(boxShadow);
      expect(edge!.blurRadius).toBeGreaterThan(0);
      expect(lift!.blurRadius).toBeGreaterThan(edge!.blurRadius!);
      expect(others).toEqual([]);
    }

    jest.mocked(useColorScheme).mockReturnValue('dark');
    const dark = await renderHook(() => useShadows());
    expect(dark.result.current).toEqual({ card: {}, floating: {} });
  });
});
