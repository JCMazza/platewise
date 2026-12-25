import { act, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { AccessibilityInfo, processColor, StyleSheet, type ViewStyle } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { cameraColors, MAX_CONTENT_WIDTH } from '@/ui/theme';
import { drawnShadows } from './support/drawn-shadows';
import { analysis, deferred, food } from './support/fakes';
import { choose, openApp, press, type } from './support/open-app';

// The camera screen: a photo or a short video of a meal, with a note about what the picture does
// not show. Whoever opens the app here has allowed AI analysis, and the phone lets it use the camera.
// What the barcode screen lays over the same camera is at the end.

/**
 * The phone's camera is a stand-in. It is ready at once and a photo comes out at once. A recording
 * runs until it is stopped. A test in which the camera fails says so.
 */
const mockCamera = { takePictureAsync: jest.fn(), recordAsync: jest.fn(), stopRecording: jest.fn() };
const mockPermission = [{ granted: true, canAskAgain: true }, jest.fn(), jest.fn()];

jest.mock('expo-camera', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  function CameraView({ ref, onCameraReady }: { ref?: React.Ref<typeof mockCamera>; onCameraReady?: () => void }) {
    React.useImperativeHandle(ref, () => mockCamera);
    React.useEffect(() => onCameraReady?.(), [onCameraReady]);
    return React.createElement(View);
  }
  return { CameraView, useCameraPermissions: () => mockPermission };
});

jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
const pickFromPhone = jest.mocked(ImagePicker.launchImageLibraryAsync);

beforeEach(() => {
  const recording = deferred<{ uri: string }>();
  mockCamera.takePictureAsync.mockReset().mockResolvedValue({ uri: 'file:///cache/photo.jpg' });
  mockCamera.recordAsync.mockReset().mockReturnValue(recording.promise);
  mockCamera.stopRecording.mockReset().mockImplementation(() => recording.resolve({ uri: 'file:///cache/video.mp4' }));
});

/** What the fake of the phone's media makes of any picture or video before it is sent. */
const PREPARED = [{ mediaType: 'image/jpeg', data: 'AAAA' }];
const RICE = /^Rice, about 100 g · 130 kcal/;
const CAMERA_FAILED = 'That did not work. Please try again.';

/** From the diary to the camera, which is ready to take a photo. The server answers every picture with rice. */
async function openCamera() {
  const fixture = await openApp();
  fixture.api.scan.mockResolvedValue(analysis([food('rice', 'Rice', 130)]));
  await press('Log food');
  await press(/^Photo or short video/);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Take photo' })).toBeEnabled());
  return fixture;
}

describe('taking a photo', () => {
  it('sends it for analysis with the note, and shows the result for checking', async () => {
    const { api, media } = await openCamera();
    await type('Note, optional', ' fried in butter ');
    await press('Take photo');

    expect(await screen.findByRole('button', { name: RICE })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeEnabled();
    expect(media.prepare).toHaveBeenCalledWith({ kind: 'photo', uri: 'file:///cache/photo.jpg' });
    expect(api.scan.mock.calls).toEqual([[{ kind: 'photo', images: PREPARED, note: 'fried in butter' }]]);
  });

  it('sends no note when none was typed', async () => {
    const { api } = await openCamera();
    await press('Take photo');

    expect(await screen.findByRole('button', { name: RICE })).toBeOnTheScreen();
    expect(api.scan.mock.calls).toEqual([[{ kind: 'photo', images: PREPARED }]]);
  });

  it('says so when the camera fails, and stays on the camera', async () => {
    mockCamera.takePictureAsync.mockRejectedValue(new Error('The camera is in use'));
    const { api } = await openCamera();
    await press('Take photo');

    expect(await screen.findByText(CAMERA_FAILED)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Take photo' })).toBeEnabled();
    expect(api.scan).not.toHaveBeenCalled();
  });
});

describe('importing from the camera screen', () => {
  const IMPORT = 'Import a photo, screenshot or video';

  it('shows on its button that the picture is on its way, and sends it with the note as it is by then', async () => {
    const { api } = await openCamera();
    const picked = deferred<Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>>();
    pickFromPhone.mockReset().mockReturnValueOnce(picked.promise);
    await type('Note, optional', 'fried');
    await press(IMPORT);
    expect(screen.getByRole('button', { name: IMPORT })).toBeBusy();
    await press(IMPORT);
    expect(pickFromPhone).toHaveBeenCalledTimes(1);
    // There is time to type while the phone gets the picture ready.
    await type('Note, optional', 'fried in butter');

    const picture = { uri: 'file:///picked/lunch.jpg', type: 'image', mimeType: 'image/jpeg', width: 1080, height: 1080 } as const;
    await act(async () => picked.resolve({ canceled: false, assets: [picture] }));
    expect(await screen.findByRole('button', { name: RICE })).toBeOnTheScreen();
    expect(api.scan.mock.calls).toEqual([[{ kind: 'photo', images: PREPARED, note: 'fried in butter' }]]);
  });
});

describe('recording a short video', () => {
  it('records until it is stopped, and sends the note as it is by then', async () => {
    const { api, media } = await openCamera();
    await choose('Video');
    await type('Note, optional', 'fried');
    await press('Record video');
    expect(await screen.findByText('Move slowly around the plate')).toBeOnTheScreen();
    expect(mockCamera.recordAsync).toHaveBeenCalledWith({ maxDuration: 8 });
    expect(api.scan).not.toHaveBeenCalled();

    // The hands are free again while the phone films, so the note may still change.
    await type('Note, optional', 'fried in butter');
    await press('Stop recording');

    expect(await screen.findByRole('button', { name: RICE })).toBeOnTheScreen();
    expect(media.prepare).toHaveBeenCalledWith({ kind: 'video', uri: 'file:///cache/video.mp4' });
    expect(api.scan.mock.calls).toEqual([[{ kind: 'video', images: PREPARED, note: 'fried in butter' }]]);
  });
});

describe('what a screen reader is told on Android', () => {
  it('the hint, whenever it changes: it is a live region', async () => {
    await openCamera();
    expect(screen.getByText('Fit the whole plate in, with a fork or your hand for scale')).toHaveProp('accessibilityLiveRegion', 'polite');
  });
});

// On Android the hint above the note is read out whenever it changes. VoiceOver has nothing of the
// kind, so on an iPhone the app says the two changes that no tap on the screen explains. These tests
// run the app as an iPhone does.
describe('what a screen reader is told on an iPhone', () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

  beforeEach(() => {
    announce.mockClear();
  });

  it('that the recording has begun', async () => {
    await openCamera();
    // The other mode was asked for by a tap, and its hint is on the screen to be read.
    await choose('Video');
    expect(await screen.findByText('Move around the plate for up to 8 seconds')).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();

    await press('Record video');
    expect(await screen.findByRole('button', { name: 'Stop recording' })).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([['Move slowly around the plate']]);

    await press('Stop recording');
    expect(await screen.findByRole('button', { name: RICE })).toBeOnTheScreen();
  });

  it('that the camera failed, each time it does', async () => {
    const secondPhoto = deferred<{ uri: string }>();
    mockCamera.takePictureAsync.mockRejectedValueOnce(new Error('The camera is in use')).mockReturnValueOnce(secondPhoto.promise);
    await openCamera();
    await press('Take photo');
    expect(await screen.findByText(CAMERA_FAILED)).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[CAMERA_FAILED]]);

    // The words leave the screen while the next photo is taken, and are said again when that fails too.
    await press('Take photo');
    expect(screen.queryByText(CAMERA_FAILED)).toBeNull();
    await act(async () => secondPhoto.reject(new Error('The camera is in use')));
    expect(await screen.findByText(CAMERA_FAILED)).toBeOnTheScreen();
    expect(announce.mock.calls).toEqual([[CAMERA_FAILED], [CAMERA_FAILED]]);
  });
});

// White corners show where to hold the code. On a white package only a darker picture around them makes them visible.
describe('the frame for a barcode', () => {
  const styleOf = (view: TestInstance): ViewStyle => StyleSheet.flatten<ViewStyle>(view.props.style) ?? {};

  /** The corners have no name to find them by: screen readers skip the frame. */
  async function openScanner() {
    await openApp(undefined, '/barcode');
    expect(await screen.findByText('Hold the barcode in the frame.')).toBeOnTheScreen();
    const corners = screen.container.queryAll((view) => styleOf(view).borderColor === cameraColors.text);
    expect(corners).toHaveLength(4);
    const frame = corners[0]!.parent!;
    return { corners, frame, window: frame.parent!.parent! };
  }

  it('dims the picture around it, all the way to the edge of the window', async () => {
    const { frame, window } = await openScanner();
    const [shade, ...others] = drawnShadows(styleOf(frame).boxShadow);
    expect(others).toEqual([]);
    expect(shade).toEqual({ offsetX: 0, offsetY: 0, spreadDistance: expect.any(Number), color: processColor(cameraColors.scrim) });

    const reach = 2 * shade!.spreadDistance!;
    expect(Number(styleOf(frame).width) + reach).toBeGreaterThanOrEqual(MAX_CONTENT_WIDTH);
    expect(Number(styleOf(frame).height) + reach).toBeGreaterThanOrEqual(Number(styleOf(window).height));
    expect(window).toHaveStyle({ overflow: 'hidden' });
  });

  it('stays clear inside, up to corners that follow its edge', async () => {
    const { corners, frame } = await openScanner();
    expect(styleOf(frame).backgroundColor).toBeUndefined();
    for (const corner of corners) {
      const { borderTopLeftRadius, borderTopRightRadius, borderBottomLeftRadius, borderBottomRightRadius } = styleOf(corner);
      const radii = [borderTopLeftRadius, borderTopRightRadius, borderBottomLeftRadius, borderBottomRightRadius];
      expect(radii.filter((radius) => radius !== undefined)).toEqual([styleOf(frame).borderRadius]);
    }
  });

  it('is dark enough around its corners for them to be seen on white', () => {
    const [black, opacity] = [cameraColors.scrim.slice(0, 7), Number.parseInt(cameraColors.scrim.slice(7), 16) / 255];
    expect(black).toBe('#000000');
    // White has a luminance of 1. This is what is left of it under the shade, and the contrast between the two as WCAG 2.2 measures it.
    const shaded = ((1 - opacity + 0.055) / 1.055) ** 2.4;
    expect(1.05 / (shaded + 0.05)).toBeGreaterThanOrEqual(3);
  });
});
