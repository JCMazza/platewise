import { addDays, toDay, type MealDraft } from '@platewise/core';
import { act, screen, waitFor } from '@testing-library/react-native';
import type { ResolvedSharePayload } from 'expo-sharing';
import { router } from 'expo-router';
import { MealApiError } from '@/services/meal-api';
import { analysis, deferred, food, meal } from './support/fakes';
import { ADULT, CONSENTED, goBack, hold, openApp, press, theNextDayBegins, type, waitUntilGone } from './support/open-app';

// A picture or a video that is shared with this app from another one, such as the screenshot of an order. The phone then opens
// the app on a screen of its own for that, and keeps the shared file until the app lets go of it.

/** The phone's side of `expo-sharing`: what was shared, and how it is handed over. The app's side of it is the real one. */
const mockPhone = { shared: [] as ResolvedSharePayload[], handOver: async (): Promise<void> => undefined };

jest.mock('expo-sharing/build/SharingNativeModule', () => ({
  __esModule: true,
  default: {
    getSharedPayloads: () => mockPhone.shared.map(({ value, shareType, mimeType }) => ({ value, shareType, mimeType })),
    getResolvedSharedPayloadsAsync: async () => {
      await mockPhone.handOver();
      return mockPhone.shared;
    },
    clearSharedPayloads: () => {
      mockPhone.shared = [];
    },
  },
}));

function file(contentType: 'image' | 'video', name: string): ResolvedSharePayload {
  const mimeType = contentType === 'image' ? 'image/png' : 'video/mp4';
  return {
    value: `content://media/${name}`,
    shareType: contentType,
    mimeType,
    contentUri: `file:///cache/expo-sharing/${name}`,
    contentType,
    contentMimeType: mimeType,
    contentSize: 1000,
    originalName: name,
  };
}
const SCREENSHOT = file('image', 'order.png');
const WORDS: ResolvedSharePayload = {
  value: 'two eggs',
  shareType: 'text',
  mimeType: 'text/plain',
  contentUri: null,
  contentType: 'text',
  contentMimeType: null,
  contentSize: null,
  originalName: null,
};

beforeEach(() => {
  mockPhone.shared = [SCREENSHOT];
  mockPhone.handOver = async () => undefined;
});

const TODAY = toDay(new Date());
const NOODLES = analysis([food('noodles', 'Fried noodles', 163)], { title: 'Fried noodles' });
const NOODLES_ROW = /^Fried noodles, about 100 g · 163 kcal/;
const OFFLINE = 'Could not reach the server. Check your connection and try again.';
const AI_QUESTION = 'Let AI look at your food?';
/** Where the phone leads when something is shared, see +native-intent.ts. */
const SHARE = '/handle-share';
const shareIntoTheRunningApp = () => act(async () => router.navigate(SHARE));

/** Another app shares something, and that starts this one. The phone hands the file over once the answer of the server is in place. */
async function startAppBySharing(answer: () => Promise<MealDraft> = async () => NOODLES) {
  const handingOver = deferred<void>();
  mockPhone.handOver = () => handingOver.promise;
  const fixture = await openApp(CONSENTED, SHARE);
  fixture.api.scan.mockImplementationOnce(answer);
  expect(await screen.findByRole('progressbar', { name: 'Opening what you shared' })).toBeOnTheScreen();
  expect(screen.queryByText('Nothing to import')).toBeNull();
  await act(async () => handingOver.resolve());
  return fixture;
}

describe('something shared from another app', () => {
  it('is analysed at once and saved like any other meal, and then the phone may let go of the file', async () => {
    const answer = deferred<MealDraft>();
    const { api, media, meals } = await startAppBySharing(() => answer.promise);
    expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();
    expect(media.prepare.mock.calls).toEqual([[{ kind: 'screenshot', uri: SCREENSHOT.contentUri }]]);
    expect(mockPhone.shared).toEqual([SCREENSHOT]);

    await act(async () => answer.resolve(NOODLES));
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(mockPhone.shared).toEqual([]);

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Fried noodles, about 163 kcal/ })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ day: TODAY, origin: 'screenshot', title: 'Fried noodles' }]);
    expect(api.scan).toHaveBeenCalledTimes(1);
  });

  it('is sent as stills when it is a video', async () => {
    const video = file('video', 'dinner.mp4');
    // The words that came with it are nothing to look at.
    mockPhone.shared = [WORDS, video];
    const { api, media } = await startAppBySharing();
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(media.prepare.mock.calls).toEqual([[{ kind: 'video', uri: video.contentUri }]]);
    expect(api.scan).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video' }));
  });

  it('is still there for a second try when the first one fails', async () => {
    const { api, media } = await startAppBySharing(async () => {
      throw new MealApiError('offline', OFFLINE);
    });
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(mockPhone.shared).toEqual([SCREENSHOT]);

    api.scan.mockResolvedValueOnce(NOODLES);
    await press('Try again');
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(media.prepare).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['there is no picture in it', () => (mockPhone.shared = [WORDS]), 'Share a picture or a video to log it.'],
    ['nothing was shared at all', () => (mockPhone.shared = []), 'Share a picture or a video to log it.'],
    [
      'the file cannot be opened',
      () => {
        mockPhone.handOver = async () => {
          throw new Error('The other app has taken it back');
        };
      },
      'The shared file could not be opened.',
    ],
  ])('says so when %s, and leads to the diary', async (_reason, arrange, explanation) => {
    arrange();
    const { api, media } = await openApp(CONSENTED, SHARE);
    expect(await screen.findByText('Nothing to import')).toBeOnTheScreen();
    expect(screen.getByText(explanation)).toBeOnTheScreen();

    await press('Go to diary');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(media.prepare).not.toHaveBeenCalled();
    expect(api.scan).not.toHaveBeenCalled();
  });
});

describe('something shared before the first use of AI', () => {
  it('waits for a yes, and is analysed after it', async () => {
    const { api, media } = await openApp(ADULT, SHARE);
    api.scan.mockResolvedValue(NOODLES);
    expect(await screen.findByText(AI_QUESTION)).toBeOnTheScreen();
    expect(media.prepare).not.toHaveBeenCalled();

    await press('Allow AI analysis');
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(api.scan).toHaveBeenCalledTimes(1);
  });

  it('is not sent after a no, which leads to the search', async () => {
    const { api, media, settings } = await openApp(ADULT, SHARE);
    await press('Log without AI');
    expect(await screen.findByLabelText('Search foods')).toBeOnTheScreen();
    expect(screen.queryByText(AI_QUESTION)).toBeNull();
    expect((await settings.load()).aiConsent).toBeNull();
    expect(media.prepare).not.toHaveBeenCalled();
    expect(api.scan).not.toHaveBeenCalled();
  });

  it('makes a new meal for today after a no, and leaves the meal alone that was only looked at before', async () => {
    const breakfast = meal('breakfast', { day: addDays(TODAY, -1) });
    const { meals } = await openApp(ADULT, '/', [breakfast]);
    await press(/^Yesterday, .+, has entries$/);
    expect(await screen.findByRole('header', { name: 'Yesterday' })).toBeOnTheScreen();
    await press(/^Meal breakfast, about 100 kcal/);
    await screen.findByRole('button', { name: 'Save changes' });

    await shareIntoTheRunningApp();
    await press('Log without AI');
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^breakfast-item/ })).toBeNull();
    expect(screen.getByText('Today')).toBeOnTheScreen();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await meals.all()).toHaveLength(2);
    expect(await meals.all()).toEqual(expect.arrayContaining([breakfast, expect.objectContaining({ day: TODAY, title: 'Banana, raw' })]));
  });
});

describe('something shared while the app is open', () => {
  it('is added to a meal that is still being put together', async () => {
    const { api, draft } = await openApp();
    api.scan.mockResolvedValue(NOODLES);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();

    await shareIntoTheRunningApp();
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    expect(draft.getState().draft.items).toHaveLength(2);
    // Whoever has forgotten about that meal is told, and can keep the two apart.
    expect(screen.getByText('1 food added to your meal')).toBeOnTheScreen();
    expect(screen.getByLabelText('Your picture')).toBeOnTheScreen();
    await press('Undo');
    expect(screen.queryByRole('button', { name: NOODLES_ROW })).toBeNull();
    expect(screen.queryByLabelText('Your picture')).toBeNull();
    expect(screen.queryByText('1 food added to your meal')).toBeNull();
    expect(screen.getByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
  });

  it('is added to the meal of a picture that is still being looked at: several screenshots of one order, say', async () => {
    const { api, meals } = await openApp();
    const first = deferred<MealDraft>();
    api.scan.mockReturnValueOnce(first.promise).mockResolvedValueOnce(analysis([food('tea', 'Iced tea', 90)], { title: 'Iced tea' }));
    await shareIntoTheRunningApp();
    expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();
    await goBack();
    mockPhone.shared = [file('image', 'order-2.png')];
    await shareIntoTheRunningApp();

    await act(async () => first.resolve(NOODLES));
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: /^Iced tea, about 100 g · 90 kcal/ })).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await meals.all()).toMatchObject([{ items: [{ name: 'Fried noodles' }, { name: 'Iced tea' }] }]);
  });

  describe('as the second screenshot of an order, whose first one is answered', () => {
    /** The first screenshot is still being looked at, and the phone holds the second one. */
    async function shareTheSecond() {
      const fixture = await openApp();
      const first = deferred<MealDraft>();
      fixture.api.scan.mockReturnValueOnce(first.promise).mockResolvedValueOnce(analysis([food('tea', 'Iced tea', 90)], { title: 'Iced tea' }));
      await shareIntoTheRunningApp();
      expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();
      await goBack();
      mockPhone.shared = [file('image', 'order-2.png')];
      return () => act(async () => first.resolve(NOODLES));
    }

    async function expectBoth() {
      expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
      expect(await screen.findByRole('button', { name: /^Iced tea, about 100 g · 90 kcal/ })).toBeOnTheScreen();
      // Once both are read, the phone may let go of the files.
      expect(mockPhone.shared).toEqual([]);
    }

    it('before the app gets to the second, is not lost', async () => {
      const answerTheFirst = await shareTheSecond();
      await answerTheFirst();
      await shareIntoTheRunningApp();
      await expectBoth();
    });

    it('while the phone hands over the second, is not lost', async () => {
      const answerTheFirst = await shareTheSecond();
      const handingOver = deferred<void>();
      mockPhone.handOver = () => handingOver.promise;
      await shareIntoTheRunningApp();
      await answerTheFirst();
      await act(async () => handingOver.resolve());
      await expectBoth();
    });
  });

  it('is added to a meal that is just being saved, and is not lost with it', async () => {
    const fixture = await openApp();
    fixture.api.scan.mockResolvedValue(NOODLES);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    const saving = hold(fixture, 'INSERT');
    await press('Add to diary');
    await shareIntoTheRunningApp();
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();

    await saving.letThrough();
    await press('Save changes');
    await waitUntilGone('Save changes');
    expect(await screen.findByRole('button', { name: / · 2 items$/ })).toBeOnTheScreen();
    expect(await fixture.meals.all()).toMatchObject([{ items: [{ name: 'Banana, raw' }, { name: 'Fried noodles' }] }]);
    expect(mockPhone.shared).toEqual([]);
  });

  it('starts a meal of its own when a meal is just being deleted, whatever was changed in that', async () => {
    const fixture = await openApp(CONSENTED, '/', [meal('lunch', { day: TODAY })]);
    fixture.api.scan.mockResolvedValue(NOODLES);
    await press(/^Meal lunch/);
    await press('A little (5 g)');
    const deleting = hold(fixture, 'DELETE');
    await press('Delete meal');
    await press('Delete');
    await shareIntoTheRunningApp();
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^(lunch-item|Cooking oil)/ })).toBeNull();

    await deleting.letThrough();
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Meal lunch/, includeHiddenElements: true })).toBeNull());
    expect(screen).toHavePathname('/review');
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Fried noodles, about 163 kcal/ })).toBeOnTheScreen();
    expect(await fixture.meals.all()).toMatchObject([{ title: 'Fried noodles', items: [{ name: 'Fried noodles' }] }]);
  });

  it('is left alone by the delete of a meal that it had taken the place of before the question was answered', async () => {
    const { api, meals } = await openApp(CONSENTED, '/', [meal('lunch', { day: TODAY })]);
    api.scan.mockResolvedValue(NOODLES);
    await press(/^Meal lunch/);
    await press('Delete meal');
    await shareIntoTheRunningApp();
    expect(await screen.findByText('Delete this meal?')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: NOODLES_ROW, includeHiddenElements: true })).toBeOnTheScreen();

    await press('Delete');
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Meal lunch/, includeHiddenElements: true })).toBeNull());
    expect(screen).toHavePathname('/review');
    expect(screen.getByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Discard meal' })).toBeEnabled();
    await goBack();
    await press(/^Unfinished meal/);
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Fried noodles, about 163 kcal/ })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ title: 'Fried noodles' }]);
  });

  it('starts a meal of its own, for today, when all there is of another one is a try that failed the day before', async () => {
    const { api, media, meals } = await openApp();
    media.prepare.mockImplementation(async ({ uri }) => ({ images: [], previewUri: `${uri}#preview` }));
    api.scan.mockRejectedValueOnce(new MealApiError('offline', OFFLINE)).mockResolvedValueOnce(NOODLES);
    mockPhone.shared = [file('image', 'lunch.png')];
    await shareIntoTheRunningApp();
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    await goBack();
    expect(await screen.findByRole('button', { name: /^Unfinished meal/ })).toBeOnTheScreen();

    await theNextDayBegins();
    mockPhone.shared = [SCREENSHOT];
    await shareIntoTheRunningApp();
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(screen.getByText('Today')).toBeOnTheScreen();
    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: /^Fried noodles, about 163 kcal/ })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ day: addDays(TODAY, 1), origin: 'screenshot' }]);
    expect(media.keepPhoto.mock.calls).toEqual([[expect.any(String), `${SCREENSHOT.contentUri}#preview`]]);
  });

  it('starts a meal of its own when a saved meal was only being looked at', async () => {
    const { api, draft, meals } = await openApp(CONSENTED, '/', [meal('lunch', { day: TODAY })]);
    api.scan.mockResolvedValue(NOODLES);
    await press(/^Meal lunch/);
    await screen.findByRole('button', { name: 'Save changes' });

    await shareIntoTheRunningApp();
    expect(await screen.findByRole('button', { name: NOODLES_ROW })).toBeOnTheScreen();
    expect(draft.getState().draft).toMatchObject({ title: 'Fried noodles', items: [{ name: 'Fried noodles' }] });
    expect(draft.getState().draft.mealId).toBeUndefined();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^(Meal lunch|Fried noodles), about/ })).toHaveLength(2));
    expect(await meals.all()).toHaveLength(2);
  });
});
