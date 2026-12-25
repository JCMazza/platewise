import { act, screen } from '@testing-library/react-native';
import * as SystemUI from 'expo-system-ui';
import { useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';
import { palettes } from '@/ui/theme';
import { ADULT, openApp } from './support/open-app';

// Behind the app is a window of the phone. Android shows it for a few frames while a screen opens or closes, in the grey
// of the phone's own theme unless the app paints it. What it is painted with is all that can be seen of that here.

jest.mock('expo-system-ui', () => ({ setBackgroundColorAsync: jest.fn() }));
const paintWindow = jest.mocked(SystemUI.setBackgroundColorAsync);

type Scheme = 'light' | 'dark';

/** The phone's setting for light and dark, which can change while the app is open. */
const phone = { scheme: 'light' as Scheme, listeners: new Set<() => void>() };

function subscribe(listener: () => void) {
  phone.listeners.add(listener);
  return () => phone.listeners.delete(listener);
}

function usePhoneScheme() {
  return useSyncExternalStore(subscribe, () => phone.scheme);
}

async function setPhoneTo(scheme: Scheme) {
  await act(async () => {
    phone.scheme = scheme;
    for (const listener of phone.listeners) listener();
  });
}

async function openDiary() {
  await openApp(ADULT);
  expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
}

beforeEach(() => {
  phone.scheme = 'light';
  jest.mocked(useColorScheme).mockImplementation(usePhoneScheme);
  paintWindow.mockReset().mockResolvedValue(undefined);
});

describe('the window behind the app', () => {
  it.each(['light', 'dark'] as const)('has the colour of the page from the start in the %s', async (scheme) => {
    phone.scheme = scheme;
    await openDiary();
    expect(paintWindow.mock.calls).toEqual([[palettes[scheme].background]]);
  });

  it('follows the phone when it changes between light and dark while the app is open', async () => {
    await openDiary();
    await setPhoneTo('dark');
    expect(paintWindow).toHaveBeenLastCalledWith(palettes.dark.background);
    await setPhoneTo('light');
    expect(paintWindow).toHaveBeenLastCalledWith(palettes.light.background);
    expect(paintWindow).toHaveBeenCalledTimes(3);
  });

  // Jest fails a test in which a rejected promise is left to itself, which is what a phone would report as an error.
  it('is no reason to stop when it cannot be painted', async () => {
    paintWindow.mockRejectedValue(new Error('There is no window'));
    await openDiary();
    expect(paintWindow).toHaveBeenCalledTimes(1);
  });
});
