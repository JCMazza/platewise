import { toDay } from '@platewise/core';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import type { ReactElement } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { ToggleRow } from '@/ui/controls';
import { FONT_FILES } from '@/ui/fonts';
import { Icon, ICONS } from '@/ui/icon';
import { AppText } from '@/ui/text';
import { palettes } from '@/ui/theme';
import { analysis, deferred, food, meal } from './support/fakes';
import { ADULT, choose, CONSENTED, openApp, press, type } from './support/open-app';

// Where the app goes another way on Android. jest.config.js has this file run on code that is compiled for Android, and only there.

jest.mock('expo-image-picker', () => ({ getPendingResultAsync: jest.fn() }));
const pickedBefore = jest.mocked(ImagePicker.getPendingResultAsync);

/** The phone's camera is a stand-in. It is ready when a test says so, and what becomes of a recording is up to the test as well. */
const mockCamera = { isReady: (): void => undefined, recordAsync: jest.fn() };
const mockPermission = [{ granted: true, canAskAgain: true }, jest.fn(), jest.fn()];
jest.mock('expo-camera', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  function CameraView({ ref, onCameraReady }: { ref?: React.Ref<typeof mockCamera>; onCameraReady: () => void }) {
    React.useImperativeHandle(ref, () => mockCamera);
    React.useEffect(() => {
      mockCamera.isReady = onCameraReady;
    }, [onCameraReady]);
    return React.createElement(View);
  }
  return { CameraView, useCameraPermissions: () => mockPermission };
});

beforeEach(() => {
  pickedBefore.mockReset().mockResolvedValue(null);
});

const TODAY = toDay(new Date());

// Android may close the app while its picker is open, to have room for it. The app is then started anew behind the picker.
describe('a picture that was picked while the app was closed', () => {
  it('is analysed when the app is back', async () => {
    const picked = deferred<ImagePicker.ImagePickerResult>();
    pickedBefore.mockReturnValue(picked.promise);
    const { api, media } = await openApp(CONSENTED);
    api.scan.mockResolvedValue(analysis([food('rice', 'Rice', 130)]));
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();

    const screenshot = { uri: 'file:///picked/order.png', type: 'image', mimeType: 'image/png', width: 1080, height: 2400 } as const;
    await act(async () => picked.resolve({ canceled: false, assets: [screenshot] }));
    expect(await screen.findByRole('button', { name: /^Rice, about 100 g · 130 kcal/ })).toBeOnTheScreen();
    expect(media.prepare.mock.calls).toEqual([[{ kind: 'screenshot', uri: 'file:///picked/order.png' }]]);
    expect(pickedBefore).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['nothing was picked', { canceled: true, assets: null }],
    ['the picker failed', { code: 'ERR_FAILED_TO_READ_IMAGE', message: 'The image could not be read' }],
  ] as const)('leaves the diary as it is when %s', async (_reason, result) => {
    pickedBefore.mockResolvedValue(result);
    const { media } = await openApp(CONSENTED);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByText('Unfinished meal')).toBeNull();
    expect(media.prepare).not.toHaveBeenCalled();
  });
});

// `SymbolView` would load the font of the symbols for every icon by itself, and draw nothing until that is done.
describe('an icon', () => {
  const FONT = 'MaterialSymbols_400Regular';

  it('is a character of a font that the app loads with the others before its first screen', async () => {
    expect(FONT_FILES).toHaveProperty(FONT);
    await render(<Icon name="add" size={28} color="primary" />);
    const symbol = screen.getByText(String.fromCharCode(ICONS.add.glyph));
    expect(symbol).toHaveStyle({ fontFamily: FONT, fontSize: 28, lineHeight: 28, color: palettes.light.primary });
    // Its box keeps its size when the phone is set to larger text.
    expect(symbol).toHaveProp('allowFontScaling', false);
    expect(screen.root).toHaveStyle({ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' });
  });

  it('is drawn this way on the screens of the app', async () => {
    await openApp(ADULT);
    expect(await screen.findByText(String.fromCharCode(ICONS.settings.glyph))).toHaveStyle({ fontFamily: FONT });
    expect(screen.container.queryAll(({ type: element }) => element === 'ViewManagerAdapter_SymbolModule')).toEqual([]);
  });
});

// Android stops the letters of a text at the limit it is given, but lets the height of their lines go on with the text size.
describe('a text that stops growing before the text size of the phone does', () => {
  const WINDOW = Dimensions.get('window');
  const version = jest.spyOn(Platform, 'Version', 'get');
  afterEach(() => act(async () => Dimensions.set({ window: WINDOW, screen: Dimensions.get('screen') })));
  afterAll(() => version.mockRestore());

  /** From this version on, Android enlarges large type less than small type. Before it all sizes grow alike. */
  const LARGE_TYPE_GROWS_LESS = 34;

  /** The size the phone is asked for, and whether it is to enlarge that by itself. */
  async function sizeOf(text: ReactElement, fontScale: number, on = LARGE_TYPE_GROWS_LESS) {
    version.mockReturnValue(on);
    Dimensions.set({ window: { ...WINDOW, fontScale }, screen: Dimensions.get('screen') });
    await render(text);
    const { style, allowFontScaling } = screen.getByText('Today').props;
    const { fontSize, lineHeight, letterSpacing }: TextStyle = StyleSheet.flatten<TextStyle>(style) ?? {};
    return { fontSize, lineHeight, letterSpacing, isEnlargedByThePhone: allowFontScaling as boolean };
  }

  const title = <AppText variant="title">Today</AppText>;
  const TITLE = { fontSize: 32, lineHeight: 38, letterSpacing: -0.3, isEnlargedByThePhone: true };
  const LARGEST_TITLE = { fontSize: 32 * 1.4, lineHeight: 38 * 1.4, letterSpacing: -0.3 * 1.4, isEnlargedByThePhone: false };

  it('keeps the height of its lines to its letters', async () => {
    const tab = (
      <AppText variant="small" maxFontSizeMultiplier={1.2} style={{ fontSize: 12, lineHeight: 15 }}>
        Today
      </AppText>
    );
    expect(await sizeOf(tab, 1.3)).toEqual({ fontSize: 12 * 1.2, lineHeight: 15 * 1.2, letterSpacing: undefined, isEnlargedByThePhone: false });
    expect(await sizeOf(tab, 2)).toEqual({ fontSize: 12 * 1.2, lineHeight: 15 * 1.2, letterSpacing: undefined, isEnlargedByThePhone: false });
    expect(await sizeOf(title, 2, LARGE_TYPE_GROWS_LESS - 1)).toEqual(LARGEST_TITLE);
  });

  it('is left to the phone until it gets there', async () => {
    expect(await sizeOf(title, 1.4, LARGE_TYPE_GROWS_LESS - 1)).toEqual(TITLE);
    expect(await sizeOf(<AppText>Today</AppText>, 2)).toEqual({ fontSize: 16, lineHeight: 24, letterSpacing: undefined, isEnlargedByThePhone: true });
  });

  // With twice the text size a title is 38 points high there instead of 64. It would jump up if the app set it to its limit.
  it('is left to a phone that enlarges large type so little that it never gets there', async () => {
    expect(await sizeOf(title, 2)).toEqual(TITLE);
    // Past twice the size all sizes grow alike again.
    expect(await sizeOf(title, 2.5)).toEqual(LARGEST_TITLE);
  });
});

// Android enlarges the title of a screen with the text size, and cuts it off where it meets the arrow back.
describe('the title of a screen', () => {
  const WINDOW = Dimensions.get('window');
  afterEach(() => act(async () => Dimensions.set({ window: WINDOW, screen: Dimensions.get('screen') })));

  it.each([
    [1, 17],
    [1.3, 17],
    [2, 17 * (1.4 / 2)],
  ])('grows with a text size of %d only as far as the longest of them fits', async (fontScale, fontSize) => {
    Dimensions.set({ window: { ...WINDOW, fontScale }, screen: Dimensions.get('screen') });
    await openApp(CONSENTED, '/capture');
    expect(await screen.findByText('Photo or video')).toHaveStyle({ fontSize });
  });

  it('grows less when it is longer than the others', async () => {
    Dimensions.set({ window: { ...WINDOW, fontScale: 2 }, screen: Dimensions.get('screen') });
    await openApp(CONSENTED, '/licenses');
    expect(await screen.findByText('Open-source licenses')).toHaveStyle({ fontSize: 17 * (1.3 / 2) });
  });
});

// The switch of Android has a thumb that is larger than its track, and nearly white on a white card.
describe('a setting that is on or off', () => {
  const row = () => screen.getByRole('switch', { name: 'Hide numbers' });
  const track = () => row().children.at(-1) as TestInstance;
  const styleOf = (part: TestInstance) => StyleSheet.flatten<ViewStyle>(part.props.style) ?? {};

  it.each([
    [false, 'outline', 0],
    [true, 'switchOn', 1],
  ] as const)('has a switch that is drawn by the app, with its thumb inside the track (on: %s)', async (value, colour, end) => {
    await render(<ToggleRow title="Hide numbers" value={value} onChange={jest.fn()} />);
    const [thumb] = track().children as TestInstance[];
    const { width, height, padding, backgroundColor } = styleOf(track());
    const { width: thumbWidth, height: thumbHeight, ...thumbStyle } = styleOf(thumb!);
    expect(backgroundColor).toBe(palettes.light[colour]);
    expect(thumbStyle.backgroundColor).toBe(palettes.light.switchThumb);
    expect(Number(thumbHeight) + 2 * Number(padding)).toBe(height);
    // At one end of the track or at the other.
    expect(thumbStyle.transform).toEqual([{ translateX: end * (Number(width) - 2 * Number(padding) - Number(thumbWidth)) }]);
  });

  it('is one switch for a finger as for a screen reader, whose thumb slides over when it changes', async () => {
    const slide = jest.spyOn(Animated, 'timing');
    const onChange = jest.fn();
    const { rerender } = await render(<ToggleRow title="Hide numbers" value={false} onChange={onChange} />);
    expect(screen.getAllByRole('switch', { includeHiddenElements: true })).toHaveLength(1);
    await fireEvent.press(row());
    expect(onChange.mock.calls).toEqual([[true]]);

    slide.mockClear();
    await rerender(<ToggleRow title="Hide numbers" value onChange={onChange} />);
    expect(slide.mock.calls).toMatchObject([[expect.anything(), { toValue: 1 }]]);
    expect(row()).toBeChecked();
    slide.mockRestore();
  });
});

describe('the camera', () => {
  it('takes nothing until it is ready again after a change between photo and video, for which Android restarts it', async () => {
    await openApp(CONSENTED, '/capture');
    expect(await screen.findByRole('button', { name: 'Take photo' })).toBeDisabled();
    await act(async () => mockCamera.isReady());
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeEnabled();

    await choose('Video');
    expect(await screen.findByRole('button', { name: 'Record video' })).toBeDisabled();
    await act(async () => mockCamera.isReady());
    expect(screen.getByRole('button', { name: 'Record video' })).toBeEnabled();
  });
});

describe('a screen reader', () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

  beforeEach(() => {
    announce.mockClear();
  });

  it('calls the three places of the app and the days of the strip tabs, and says which one is open', async () => {
    await openApp(ADULT);
    expect(await screen.findByRole('tab', { name: 'Diary' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Trends' })).not.toBeSelected();
    expect(screen.getAllByRole('tab', { name: /, nothing logged$/ })).toHaveLength(7);
    expect(screen.getAllByRole('tab', { name: /, nothing logged$/, selected: true })).toHaveLength(1);
  });

  // TalkBack reads a live region out by itself whenever it changes. If the app said the same, it would be heard twice.
  it('hears the day of a meal from the screen alone', async () => {
    await openApp(ADULT, '/', [meal('lunch', { day: TODAY })]);
    await press(/^Meal lunch/);
    await press('A day earlier');
    expect(await screen.findByText('Yesterday')).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(announce).not.toHaveBeenCalled();
  });

  it('hears the suggested target from the screen alone', async () => {
    const profile = { age: 34, sex: 'female', heightCm: 168, weightKg: 70, activity: 'light', goal: 'maintain' } as const;
    await openApp({ ...ADULT, profile }, '/target');
    const before = String((await screen.findByText(/^About .+ kcal a day$/)).props.children);
    await type('Age', '64');
    const suggestion = screen.getByText(/^About .+ kcal a day$/);
    expect(suggestion).not.toHaveTextContent(before);
    expect(suggestion).toHaveProp('accessibilityLiveRegion', 'polite');
    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(announce).not.toHaveBeenCalled();
  });

  it('hears from the screen alone that a recording has begun, and that it failed', async () => {
    const recording = deferred<{ uri: string }>();
    mockCamera.recordAsync.mockReturnValue(recording.promise);
    await openApp(CONSENTED, '/capture');
    await choose('Video');
    await act(async () => mockCamera.isReady());
    await press('Record video');
    expect(await screen.findByText('Move slowly around the plate')).toHaveProp('accessibilityLiveRegion', 'polite');

    await act(async () => recording.reject(new Error('The camera is in use')));
    expect(await screen.findByText('That did not work. Please try again.')).toHaveProp('accessibilityLiveRegion', 'polite');
    expect(announce).not.toHaveBeenCalled();
  });

  it('is told by the app which day the diary shows, whose heading is no live region', async () => {
    await openApp(ADULT);
    await press('Previous day');
    expect(await screen.findByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^Yesterday, /)]]);
    await press('Today');
    expect(await screen.findByRole('header', { name: 'Today' })).toBeOnTheScreen();
    expect(announce).toHaveBeenCalledTimes(2);
  });
});
