import { screen } from '@testing-library/react-native';
import { processColor, StyleSheet, useColorScheme, type ViewStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { palettes } from '@/ui/theme';
import { ADULT, openApp, openTab } from './support/open-app';

// The pages scroll behind the tab bar, and a short fade above it keeps them from being cut off in the middle of a
// line. Nothing is laid out or drawn here, so these tests hold what that look rests on, in the navigator as it is.
// The tabs themselves are in ui-kit.test.tsx, and where they lead is in navigation.test.tsx.

const styleOf = (view: TestInstance): ViewStyle => StyleSheet.flatten<ViewStyle>(view.props.style) ?? {};

/** The tab bar of the open app, and the fade in it. */
async function theBar() {
  const bar = (await screen.findByRole('button', { name: 'Settings' })).parent!.parent!;
  const fades = bar.queryAll((view) => view.type === 'ViewManagerAdapter_ExpoLinearGradient');
  expect(fades).toHaveLength(1);
  return { bar, fade: fades[0]! };
}

describe('the fade above the tab bar', () => {
  afterEach(() => {
    jest.mocked(useColorScheme).mockReturnValue('light');
  });

  it.each(['light', 'dark'] as const)('runs from the colour of the page without opacity to that colour in full in the %s', async (scheme) => {
    jest.mocked(useColorScheme).mockReturnValue(scheme);
    await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    const { bar, fade } = await theBar();
    const page = palettes[scheme].background;
    expect(bar).toHaveStyle({ backgroundColor: page });
    // As the phone gets them, in numbers: the first two digits are the opacity, the other six the colour.
    const inFull = Number(processColor(page));
    expect(fade).toHaveProp('colors', [inFull & 0x00ffffff, inFull]);
  });

  it('is drawn over the page, and nothing around it cuts it off', async () => {
    await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    const { bar, fade } = await theBar();
    // What comes later is drawn on top: the bar after the pages, and in the bar the tabs with their shadow after the fade.
    const [pages, ...others] = bar.parent!.children as TestInstance[];
    expect(pages!.queryAll((view) => view.props.children === 'Nothing logged yet')).not.toHaveLength(0);
    expect(others.map((view) => view === bar)).toEqual([true]);
    expect(bar.children.indexOf(fade)).toBe(0);
    for (let around = fade.parent; around; around = around.parent) expect(styleOf(around).overflow ?? 'visible').toBe('visible');
  });

  it('ends where the bar begins, takes no room, and leaves the last line of every page alone', async () => {
    await openApp(ADULT);
    for (const [tab, text] of [['Diary', 'Nothing logged yet'], ['Trends', 'Nothing to show yet'], ['Settings', 'Hide numbers']] as const) {
      await openTab(tab);
      expect(await screen.findByText(text)).toBeOnTheScreen();
    }
    const { bar, fade } = await theBar();
    const { height, ...place } = styleOf(fade);
    expect(place).toEqual({ position: 'absolute', top: -Number(height), left: 0, right: 0 });

    const pages = bar.parent!.queryAll((view) => view.props.contentContainerStyle !== undefined);
    expect(pages).toHaveLength(3);
    for (const page of pages) expect(StyleSheet.flatten<ViewStyle>(page.props.contentContainerStyle)?.paddingBottom).toBeGreaterThan(Number(height));
  });

  it('takes no touches and is not there for a screen reader', async () => {
    await openApp(ADULT);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    const { fade } = await theBar();
    expect(fade).toHaveProp('pointerEvents', 'none');
    expect(fade).toHaveProp('accessibilityElementsHidden', true);
    expect(fade).toHaveProp('importantForAccessibility', 'no-hide-descendants');
  });
});
