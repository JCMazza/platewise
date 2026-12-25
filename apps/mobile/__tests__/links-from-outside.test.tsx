import { addDays, toDay } from '@platewise/core';
import { act, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import type { URLListener } from 'expo-linking';
import { router } from 'expo-router';
import type { EmitterSubscription } from 'react-native';
import { redirectSystemPath } from '@/app/+native-intent';
import { ADULT, aMomentPasses, CONSENTED, goBack, hold, openApp, press, type, waitUntilGone } from './support/open-app';

// A web page or another app can open a screen of this one with a link such as platewise://add.
// Which screen that is, is all it can decide: what else the link says is dropped on the way in.

// The phone's picker is a fake. It closes without a choice, as when the user backs out of it.
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
const pickFromPhone = jest.mocked(ImagePicker.launchImageLibraryAsync);

/** What the phone calls when a link is followed while the app is running. The router's tools for tests leave it out. */
const linkListeners = new Set<URLListener>();
jest.spyOn(jest.requireMock<typeof import('expo-linking')>('expo-linking'), 'addEventListener').mockImplementation((_type, listener) => {
  linkListeners.add(listener);
  return { remove: () => linkListeners.delete(listener) } as unknown as EmitterSubscription;
});

beforeEach(() => {
  pickFromPhone.mockReset().mockResolvedValue({ canceled: true, assets: null });
});

const TODAY = toDay(new Date());
const YESTERDAY = addDays(TODAY, -1);
const IMPORT = /^Import a screenshot, photo or video/;

/** Another app follows a link into this one, which is open already. */
const followLink = (url: string) =>
  act(async () => {
    for (const listener of linkListeners) listener({ url });
  });

describe('a link from outside the app', () => {
  it.each([
    ['platewise://trends', 'platewise://trends'],
    ['platewise://add?then=import', 'platewise://add'],
    ['platewise://quick-add?name=Rice', 'platewise://quick-add'],
    // Taken apart twice, as the router does, this one asks for the picker as well.
    ['platewise://add?x=1%26then%3Dimport', 'platewise://add'],
    // The app is started with a path instead of the whole link in the tests below.
    ['/add?then=import', '/add'],
    // Content shared from another app.
    ['platewise://expo-sharing', '/handle-share'],
    ['platewise://expo-sharing?then=import', '/handle-share'],
  ])('%s leads to %s', (path, expected) => {
    expect(redirectSystemPath({ path, initial: true })).toBe(expected);
    expect(redirectSystemPath({ path, initial: false })).toBe(expected);
  });

  it('starts the app on “Log food” without opening the picker, although AI is allowed', async () => {
    await openApp(CONSENTED, '/add?then=import');
    expect(await screen.findByRole('button', { name: IMPORT })).toBeOnTheScreen();
    await aMomentPasses();
    expect(pickFromPhone).not.toHaveBeenCalled();
  });

  it.each(['platewise://add?then=import', 'platewise://add?x=1%26then%3Dimport'])(
    'opens “Log food” in the running app without opening the picker: %s',
    async (link) => {
      await openApp(CONSENTED, '/settings');
      expect(await screen.findByRole('switch', { name: 'AI analysis' })).toBeChecked();
      await followLink(link);
      expect(await screen.findByRole('button', { name: IMPORT })).toBeOnTheScreen();
      await aMomentPasses();
      expect(pickFromPhone).not.toHaveBeenCalled();
    },
  );

  it('can ask for a yes to AI, and does not decide what follows from it', async () => {
    const { settings } = await openApp(ADULT, '/consent?next=/add&then=import');
    await press('Allow AI analysis');
    await waitUntilGone('Allow AI analysis');
    expect(await screen.findByLabelText('0 kcal, 0 meals')).toBeOnTheScreen();
    await aMomentPasses();
    expect(pickFromPhone).not.toHaveBeenCalled();
    expect((await settings.load()).aiConsent).toMatchObject({ version: 1 });
  });

  // Two names at once are a list to the router, and no text for a field.
  it.each(['/quick-add?name=Rice', '/quick-add?name=Rice&name=Beans'])('writes nothing into a form: %s', async (link) => {
    await openApp(ADULT, link);
    expect(await screen.findByLabelText('Name')).toHaveDisplayValue('');
  });

  it.each([
    ['', async (saving: ReturnType<typeof hold>) => saving.letThrough()],
    [
      ', also when that was still being saved while its screen was left',
      async (saving: ReturnType<typeof hold>) => {
        await goBack();
        await goBack();
        await saving.letThrough();
      },
    ],
  ])('starts a meal for today, whichever day the last one was saved for%s', async (_when, finish) => {
    const fixture = await openApp(ADULT);
    await press('Previous day');
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await finish(saving);
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Banana.* · 1 item$/ })).toBeOnTheScreen();
    expect(screen.getByText('Yesterday')).toBeOnTheScreen();

    await followLink('platewise://search');
    await type('Search foods', 'apple');
    await press(/^Apple/);
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByText('Today')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Apple.* · 1 item$/ })).toBeOnTheScreen();
    expect((await fixture.meals.all()).map(({ day }) => day)).toEqual([YESTERDAY, TODAY]);
  });

  it('opens the diary when it only starts a development build', async () => {
    await openApp(ADULT, '/settings');
    await followLink('platewise://expo-development-client/?url=http%3A%2F%2Flocalhost%3A8081');
    expect(await screen.findByLabelText('0 kcal, 0 meals')).toBeOnTheScreen();
  });
});

// The consent screen does this after a yes, see log-with-ai.test.tsx. It does not go through a link.
describe('the app itself', () => {
  const askForThePicker = () => act(async () => router.navigate({ pathname: '/add', params: { then: 'import' } }));

  it('can have “Log food” open the picker', async () => {
    await openApp(CONSENTED);
    await askForThePicker();
    await waitFor(() => expect(pickFromPhone).toHaveBeenCalledTimes(1));
  });

  it('gets no picker once “Log food” was left again', async () => {
    await openApp(CONSENTED);
    await askForThePicker();
    // The clock of the app stands still until something waits, so the picker is still to come.
    expect(screen.getByRole('button', { name: IMPORT })).toBeOnTheScreen();
    expect(pickFromPhone).not.toHaveBeenCalled();

    await goBack();
    await waitUntilGone(IMPORT);
    await aMomentPasses();
    expect(pickFromPhone).not.toHaveBeenCalled();
  });

  it('gets no picker while AI is off, nor later over the screen that a yes was given for', async () => {
    await openApp(ADULT);
    await askForThePicker();
    expect(await screen.findByText('AI is off until you allow it. You are asked first.')).toBeOnTheScreen();
    await aMomentPasses();
    expect(pickFromPhone).not.toHaveBeenCalled();

    await press(/^Describe it/);
    await press('Allow AI analysis');
    expect(await screen.findByLabelText('What did you have?')).toBeOnTheScreen();
    await aMomentPasses();
    expect(pickFromPhone).not.toHaveBeenCalled();
  });
});
