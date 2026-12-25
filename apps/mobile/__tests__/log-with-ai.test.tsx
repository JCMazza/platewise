import { toDay, type MealDraft } from '@platewise/core';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { MealApiError } from '@/services/meal-api';
import { analysis, deferred, food, meal } from './support/fakes';
import { ADULT, aMomentPasses, goBack, openApp, press, pressTwiceAtOnce, type, waitUntilGone } from './support/open-app';

// Logging with AI, against a server without a key: it answers with sample data and says so.
// The server is a fake in these tests. None of them reaches a real one. Whoever opens the app
// here has allowed AI analysis already, except where a test says otherwise.

// The phone's picker is a fake too. It closes without a choice, as when the user backs out of it,
// except where a test picks something.
jest.mock('expo-image-picker', () => ({ launchImageLibraryAsync: jest.fn() }));
const pickFromPhone = jest.mocked(ImagePicker.launchImageLibraryAsync);

beforeEach(() => {
  pickFromPhone.mockReset().mockResolvedValue({ canceled: true, assets: null });
});

const TODAY = toDay(new Date());
const QUESTION = 'Was the rice cooked with butter or oil?';

/** The kind of answer the server gives while it has no AI key: sample foods, marked as such, and a question. */
const SAMPLE = analysis([food('salmon', 'Baked salmon fillet', 206), food('rice', 'White rice', 129)], {
  title: 'Salmon and rice',
  demo: true,
  clarification: { question: QUESTION, options: ['No, plain', 'A little', 'Quite a bit'] },
});

const OFFLINE = 'Could not reach the server. Check your connection and try again.';
const DAILY_LIMIT = 'Daily analysis limit reached. Search and manual entry still work.';
const UNREADABLE = 'This picture or video could not be read. Try another one.';

const AI_QUESTION = 'Let AI look at your food?';
const AI_IS_OFF = 'AI is off until you allow it. You are asked first.';
const IMPORT = /^Import a screenshot, photo or video/;

/** From the diary to the check screen, by way of a description. */
async function describeMeal(words: string) {
  await press('Log food');
  await press(/^Describe it/);
  await type('What did you have?', words);
  await press('Continue');
}

describe('before the first use of AI', () => {
  it.each([
    ['the camera', /^Photo or short video/],
    ['a picture from the phone', /^Import a screenshot, photo or video/],
    ['a description', /^Describe it/],
  ])('asks before %s is used, and “Log without AI” goes to the search', async (_way, tile) => {
    const { api, settings } = await openApp(ADULT);
    await press('Log food');
    expect(await screen.findByText(AI_IS_OFF)).toBeOnTheScreen();

    await press(tile);
    expect(await screen.findByText(AI_QUESTION)).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toBeNull();

    await press('Log without AI');
    expect(await screen.findByLabelText('Search foods')).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toBeNull();
    expect(api.scan).not.toHaveBeenCalled();
    expect(api.describe).not.toHaveBeenCalled();
  });

  it('“Allow AI analysis” saves the answer once and goes on to what was asked for', async () => {
    const { settings } = await openApp(ADULT);
    await press('Log food');
    await press(/^Describe it/);
    await press('Allow AI analysis');
    expect(await screen.findByLabelText('What did you have?')).toBeOnTheScreen();
    const allowed = (await settings.load()).aiConsent;
    expect(allowed).toMatchObject({ version: 1 });

    // The next time nothing is asked, and the note about it is gone.
    await goBack();
    await waitFor(() => expect(screen.queryByText(AI_IS_OFF)).toBeNull());
    await press(/^Describe it/);
    expect(await screen.findByLabelText('What did you have?')).toBeOnTheScreen();
    expect(screen.queryByText(AI_QUESTION)).toBeNull();
    expect((await settings.load()).aiConsent).toEqual(allowed);
  });

  it('says what is not sent, and leads on to the privacy notes', async () => {
    await openApp(ADULT);
    await press('Log food');
    await press(/^Describe it/);
    expect(await screen.findByText('What is never sent')).toBeOnTheScreen();
    expect(
      screen.getByText('The rest of your diary, your age and body details and your target. Pictures already in your diary are not sent again.'),
    ).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('link', { name: 'Read the full details in the privacy notes' }));
    expect(await screen.findByText(/^Last updated/)).toBeOnTheScreen();
  });
});

describe('importing a picture before the first use of AI', () => {
  it('opens the picker after “Allow AI analysis” without a second tap, and only that once', async () => {
    const { settings } = await openApp(ADULT);
    await press('Log food');
    await press(IMPORT);
    expect(await screen.findByText(AI_QUESTION)).toBeOnTheScreen();
    expect(pickFromPhone).not.toHaveBeenCalled();

    await press('Allow AI analysis');
    await waitUntilGone('Allow AI analysis');
    await waitFor(() => expect(pickFromPhone).toHaveBeenCalledTimes(1));
    // The route no longer asks for the picker, however often the screen is drawn or shown from here on.
    expect(screen).toHaveSearchParams({});
    expect((await settings.load()).aiConsent).toMatchObject({ version: 1 });

    // Nothing was picked, so the ways to log food are still there. Leaving them and coming back opens nothing.
    await press(/^Search foods/);
    expect(await screen.findByLabelText('Search foods')).toBeOnTheScreen();
    await goBack();
    await waitFor(() => expect(screen.queryByLabelText('Search foods')).toBeNull());
    await aMomentPasses();
    expect(pickFromPhone).toHaveBeenCalledTimes(1);

    // From now on the tile opens the picker itself.
    await press(IMPORT);
    await waitFor(() => expect(pickFromPhone).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(AI_QUESTION)).toBeNull();
  });

  it('goes on to the check screen with the picture that was picked there', async () => {
    const { api, media } = await openApp(ADULT);
    api.scan.mockResolvedValue(SAMPLE);
    const screenshot = { uri: 'file:///picked/order.png', type: 'image', mimeType: 'image/png', width: 1080, height: 2400 } as const;
    pickFromPhone.mockResolvedValue({ canceled: false, assets: [screenshot] });
    await press('Log food');
    await press(IMPORT);
    await press('Allow AI analysis');

    expect(await screen.findByText('Sample result')).toBeOnTheScreen();
    expect(screen.getByText('2 items')).toBeOnTheScreen();
    expect(pickFromPhone).toHaveBeenCalledTimes(1);
    expect(media.prepare).toHaveBeenCalledWith({ kind: 'screenshot', uri: 'file:///picked/order.png' });
    expect(api.scan).toHaveBeenCalledTimes(1);
  });

  it('leaves the picker closed when the answer is no', async () => {
    const { settings } = await openApp(ADULT);
    await press('Log food');
    // Going back from the question is a no as well.
    await press(IMPORT);
    expect(await screen.findByText(AI_QUESTION)).toBeOnTheScreen();
    await goBack();
    await waitFor(() => expect(screen.queryByText(AI_QUESTION)).toBeNull());
    await aMomentPasses();
    expect(pickFromPhone).not.toHaveBeenCalled();

    await press(IMPORT);
    await press('Log without AI');
    expect(await screen.findByLabelText('Search foods')).toBeOnTheScreen();

    // Back on the ways to log food, AI is as off as before.
    await goBack();
    await waitFor(() => expect(screen.queryByLabelText('Search foods')).toBeNull());
    expect(screen.getByText(AI_IS_OFF)).toBeOnTheScreen();
    await aMomentPasses();
    expect(pickFromPhone).not.toHaveBeenCalled();
    expect((await settings.load()).aiConsent).toBeNull();
  });

});

describe('a picture or video that takes the phone a while to open', () => {
  // The picker is closed by then, and the ways to log food are back on the screen.
  const VIDEO = { canceled: false, assets: [{ uri: 'file:///picked/dinner.mp4', type: 'video', mimeType: 'video/mp4', width: 1080, height: 1920 }] } as const;
  type Picked = Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>;

  async function pickSomethingSlow() {
    const { api, draft, media } = await openApp();
    api.scan.mockResolvedValue(SAMPLE);
    const picked = deferred<Picked>();
    pickFromPhone.mockReturnValueOnce(picked.promise);
    await press('Log food');
    await press(IMPORT);
    return { api, draft, media, picked };
  }

  it('shows on its tile that it is on its way, and is asked for once', async () => {
    const { api, picked } = await pickSomethingSlow();
    expect(screen.getByRole('button', { name: IMPORT })).toBeBusy();
    expect(screen.getByRole('button', { name: IMPORT })).toBeDisabled();
    await press(IMPORT);
    expect(pickFromPhone).toHaveBeenCalledTimes(1);

    await act(async () => picked.resolve({ ...VIDEO, assets: [...VIDEO.assets] }));
    expect(await screen.findByText('Sample result')).toBeOnTheScreen();
    expect(api.scan).toHaveBeenCalledWith(expect.objectContaining({ kind: 'video' }));
  });

  it('leaves its tile as it was when the picker is closed without a choice', async () => {
    const { picked } = await pickSomethingSlow();
    await act(async () => picked.resolve({ canceled: true, assets: null }));
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT })).toBeEnabled());
    expect(screen.getByRole('button', { name: IMPORT })).not.toBeBusy();
    expect(screen).toHavePathname('/add');
  });

  // Android takes its picker for open until the phone is done with what was picked. It answers the next call with “canceled” at
  // once, and that answer sets it right.
  it('can be given up for something else: the picker opens again on the first tap, and closes when it is closed', async () => {
    const { api, picked } = await pickSomethingSlow();
    await goBack();
    await press('Log food');
    const closed = deferred<Picked>();
    pickFromPhone.mockResolvedValueOnce({ canceled: true, assets: null }).mockReturnValueOnce(closed.promise);
    await press(IMPORT);
    await waitFor(() => expect(pickFromPhone).toHaveBeenCalledTimes(3));
    await aMomentPasses();
    await act(async () => closed.resolve({ canceled: true, assets: null }));
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT })).toBeEnabled());

    // Closed by somebody who has looked at it, it stays closed, although the phone is still at work on the video.
    const looking = deferred<Picked>();
    pickFromPhone.mockReturnValueOnce(looking.promise);
    await press(IMPORT);
    for (let moments = 0; moments < 5; moments++) await aMomentPasses();
    await act(async () => looking.resolve({ canceled: true, assets: null }));
    await waitFor(() => expect(screen.getByRole('button', { name: IMPORT })).toBeEnabled());
    expect(pickFromPhone).toHaveBeenCalledTimes(4);

    await act(async () => picked.resolve({ ...VIDEO, assets: [...VIDEO.assets] }));
    await aMomentPasses();
    expect(screen).toHavePathname('/add');
    expect(api.scan).not.toHaveBeenCalled();
  });

  describe.each([
    ['arrives', (picked: ReturnType<typeof deferred<Picked>>) => picked.resolve({ ...VIDEO, assets: [...VIDEO.assets] })],
    ['fails', (picked: ReturnType<typeof deferred<Picked>>) => picked.reject(new Error('The representation could not be loaded'))],
  ])('and then %s', (_how, settle) => {
    it('leaves somebody in the diary who has gone back there', async () => {
      const { draft, media, picked } = await pickSomethingSlow();
      await goBack();
      expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
      await act(async () => settle(picked));
      await aMomentPasses();
      expect(screen).toHavePathname('/');
      expect(screen.getByText('Nothing logged yet')).toBeOnTheScreen();
      expect(media.prepare).not.toHaveBeenCalled();
      expect(draft.getState()).toMatchObject({ busy: undefined, error: undefined, draft: { items: [] } });
    });

    it('leaves somebody alone who is filling in a form by then', async () => {
      const { media, picked } = await pickSomethingSlow();
      await press(/^Enter it yourself/);
      await type('Name', 'Soup of my grandmother');
      await act(async () => settle(picked));
      await aMomentPasses();
      expect(screen).toHavePathname('/quick-add');
      expect(screen.getByLabelText('Name')).toHaveDisplayValue('Soup of my grandmother');
      expect(media.prepare).not.toHaveBeenCalled();

      // Back on the ways to log food, another one can be picked.
      await goBack();
      await waitFor(() => expect(screen.getByRole('button', { name: IMPORT })).toBeEnabled());
    });
  });
});

describe('a picture that the phone cannot hand over', () => {
  it('ends on the check screen like one that cannot be read, and another one can be picked from there', async () => {
    const { api, media } = await openApp();
    api.scan.mockResolvedValue(SAMPLE);
    // For example a photo that is still in iCloud while there is no connection.
    pickFromPhone.mockRejectedValueOnce(new Error('The representation could not be loaded'));
    await press('Log food');
    await press(IMPORT);
    expect(await screen.findByText(UNREADABLE)).toBeOnTheScreen();
    expect(screen).toHavePathname('/review');
    expect(media.prepare).not.toHaveBeenCalled();
    // The phone would fail again in the same way, so nothing offers to repeat it.
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();

    pickFromPhone.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///picked/lunch.jpg', type: 'image', mimeType: 'image/jpeg', width: 1080, height: 1080 }] });
    await press('Add food');
    await press(IMPORT);
    expect(await screen.findByText('Sample result')).toBeOnTheScreen();
    expect(screen.queryByText(UNREADABLE)).toBeNull();
    expect(media.prepare.mock.calls).toEqual([[{ kind: 'photo', uri: 'file:///picked/lunch.jpg' }]]);
  });

  it('does not take away what is waiting for another try', async () => {
    const { api } = await openApp();
    api.describe.mockRejectedValueOnce(new MealApiError('offline', OFFLINE)).mockResolvedValueOnce(SAMPLE);
    await describeMeal('salmon with rice');
    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();

    pickFromPhone.mockRejectedValueOnce(new Error('The representation could not be loaded'));
    await press('Add food');
    await press(IMPORT);
    expect(await screen.findByText(UNREADABLE)).toBeOnTheScreen();
    await press('Try again');
    expect(await screen.findByText('Sample result')).toBeOnTheScreen();
    expect(screen.queryByText(UNREADABLE)).toBeNull();
    expect(api.describe.mock.calls).toEqual([['salmon with rice'], ['salmon with rice']]);
  });
});

describe('a yes that the phone cannot store', () => {
  it('leads nowhere, and can be given again', async () => {
    const { settings } = await openApp(ADULT);
    jest.spyOn(settings, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    await press('Log food');
    await press(/^Describe it/);
    await press('Allow AI analysis');
    expect(await screen.findByText('That could not be saved')).toBeOnTheScreen();

    await press('OK');
    expect(screen.getByText(AI_QUESTION)).toBeOnTheScreen();
    expect(screen.queryByLabelText('What did you have?')).toBeNull();
    expect((await settings.load()).aiConsent).toBeNull();

    await press('Allow AI analysis');
    expect(await screen.findByLabelText('What did you have?')).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toMatchObject({ version: 1 });
  });
});

describe('asked about AI by a link, with nothing behind the question', () => {
  it('goes to the diary on “Not now”', async () => {
    const { settings } = await openApp(ADULT, '/consent');
    expect(await screen.findByText(AI_QUESTION)).toBeOnTheScreen();

    await press('Not now');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByText(AI_QUESTION)).toBeNull();
    expect((await settings.load()).aiConsent).toBeNull();
  });
});

describe('asked about AI by someone who was not about to log food', () => {
  it('goes back to the settings on “Not now”, and AI stays off', async () => {
    const { settings } = await openApp(ADULT, '/settings');
    await fireEvent.press(await screen.findByRole('switch', { name: 'AI analysis' }));
    expect(await screen.findByText(AI_QUESTION)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Log without AI' })).toBeNull();

    await press('Not now');
    await waitUntilGone('Not now');
    expect(screen.getByRole('switch', { name: 'AI analysis' })).not.toBeChecked();
    expect(screen.queryByLabelText('Search foods')).toBeNull();
    expect((await settings.load()).aiConsent).toBeNull();
  });

  it('goes back to the meal that was being corrected on “Not now”, with the words still there', async () => {
    const { api, settings } = await openApp(ADULT, '/', [meal('lunch', { day: TODAY })]);
    await press(/^Meal lunch/);
    await type('Something not right?', 'It was half of that');
    await press('Fix it');
    expect(await screen.findByText(AI_QUESTION)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Log without AI' })).toBeNull();

    await press('Not now');
    await waitUntilGone('Not now');
    expect(screen.getByLabelText('Something not right?')).toHaveDisplayValue('It was half of that');
    expect(screen.queryByLabelText('Search foods')).toBeNull();
    expect(api.revise).not.toHaveBeenCalled();
    expect((await settings.load()).aiConsent).toBeNull();
  });
});

describe('describing a meal', () => {
  it('fills the field from an example, and keeps the examples away from the user’s own words', async () => {
    await openApp();
    await press('Log food');
    await press(/^Describe it/);
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeDisabled();

    await press('Example: Cheese sandwich and an apple');
    expect(screen.getByLabelText('What did you have?')).toHaveDisplayValue('Cheese sandwich and an apple');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();

    await type('What did you have?', 'Two slices of rye bread');
    expect(screen.queryByRole('button', { name: /^Example: / })).toBeNull();
  });

  it('sends the words and shows the draft when it arrives, marked as a sample', async () => {
    const { api } = await openApp();
    const answer = deferred<MealDraft>();
    api.describe.mockReturnValue(answer.promise);
    await describeMeal('  salmon with rice ');

    expect(await screen.findByText('Working out what this is…')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeDisabled();
    expect(api.describe).toHaveBeenCalledTimes(1);
    expect(api.describe).toHaveBeenCalledWith('salmon with rice');

    await act(async () => answer.resolve(SAMPLE));
    expect(await screen.findByText('Sample result')).toBeOnTheScreen();
    expect(screen.getByText('The server has no AI key yet, so this is example data and not what is in your picture or text.')).toBeOnTheScreen();
    expect(screen.queryByText('Working out what this is…')).toBeNull();
    expect(screen.getByText('2 items')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Baked salmon fillet, about 100 g · 206 kcal/ })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^White rice, about 100 g · 129 kcal/ })).toBeOnTheScreen();
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Salmon and rice');
    expect(screen.getByText(QUESTION)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeEnabled();
  });

  it('sends the words once for two quick taps on a phone that is busy', async () => {
    const { api } = await openApp();
    api.describe.mockResolvedValue(SAMPLE);
    await press('Log food');
    await press(/^Describe it/);
    await type('What did you have?', 'salmon with rice');
    await pressTwiceAtOnce('Continue');
    expect(await screen.findByText('2 items')).toBeOnTheScreen();
    expect(api.describe).toHaveBeenCalledTimes(1);
  });

  it('answers the question, which corrects the draft, and saves it', async () => {
    const { api, meals } = await openApp();
    api.describe.mockResolvedValue(SAMPLE);
    api.revise.mockResolvedValue(analysis([food('salmon', 'Baked salmon fillet', 206), food('rice', 'White rice', 150)], { title: 'Salmon and buttered rice' }));
    await describeMeal('salmon with rice');

    await press('A little');
    expect(await screen.findByText('Correction applied')).toBeOnTheScreen();
    expect(api.revise).toHaveBeenCalledTimes(1);
    expect(api.revise).toHaveBeenCalledWith(SAMPLE.items, `${QUESTION} A little`);
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.getByRole('button', { name: /^White rice, about 100 g · 150 kcal/ })).toBeOnTheScreen();
    expect(screen.getByText('Sample result')).toBeOnTheScreen();
    // The name was made for the foods, so it changes together with them.
    expect(screen.getByLabelText('Meal name')).toHaveDisplayValue('Salmon and buttered rice');

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Salmon and buttered rice, about 356 kcal · 2 items' })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ title: 'Salmon and buttered rice', origin: 'text', items: [{ name: 'Baked salmon fillet' }, { name: 'White rice', per100g: { kcal: 150 } }] }]);
  });

  it('skips the question and saves the draft as it came', async () => {
    const { api, meals } = await openApp();
    api.describe.mockResolvedValue(SAMPLE);
    await describeMeal('salmon with rice');

    await press('Skip');
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(screen.queryByText('Correction applied')).toBeNull();
    expect(api.revise).not.toHaveBeenCalled();

    await press('Add to diary');
    await waitUntilGone('Add to diary');
    expect(await screen.findByRole('button', { name: 'Salmon and rice, about 335 kcal · 2 items' })).toBeOnTheScreen();
    expect(await meals.all()).toMatchObject([{ title: 'Salmon and rice', items: [{ per100g: { kcal: 206 } }, { per100g: { kcal: 129 } }] }]);
  });
});

describe('a food that the search does not know', () => {
  it('can be described instead, starting with the words that were searched for', async () => {
    const { api } = await openApp();
    api.describe.mockResolvedValue(SAMPLE);
    await press('Log food');
    await press(/^Search foods/);
    await type('Search foods', 'qqqq');
    expect(await screen.findByText('Try a simpler word, describe it, or enter it yourself.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Enter it yourself' })).toBeOnTheScreen();

    await press('Describe it');
    expect(await screen.findByLabelText('What did you have?')).toHaveDisplayValue('qqqq');
    // Those are words of one's own, which no example may replace.
    expect(screen.queryByText('Try an example')).toBeNull();

    await type('What did you have?', 'qqqq, two slices');
    await press('Continue');
    expect(await screen.findByText('Sample result')).toBeOnTheScreen();
    expect(api.describe.mock.calls).toEqual([['qqqq, two slices']]);
  });
});

describe('when the analysis fails', () => {
  it('says that the server could not be reached, and tries again when asked', async () => {
    const { api } = await openApp();
    api.describe.mockRejectedValueOnce(new MealApiError('offline', OFFLINE)).mockResolvedValueOnce(SAMPLE);
    await describeMeal('salmon with rice');

    expect(await screen.findByText(OFFLINE)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Search foods' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeDisabled();

    await press('Try again');
    expect(await screen.findByText('Sample result')).toBeOnTheScreen();
    expect(screen.queryByText(OFFLINE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(api.describe).toHaveBeenCalledTimes(2);
    expect(api.describe).toHaveBeenLastCalledWith('salmon with rice');
  });

  it('says that the daily limit is reached, and adding food yourself still works', async () => {
    const { api } = await openApp();
    api.describe.mockRejectedValue(new MealApiError('quota-exceeded', DAILY_LIMIT));
    await describeMeal('salmon with rice');

    expect(await screen.findByText(DAILY_LIMIT)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();

    await press('Search foods');
    await type('Search foods', 'banana');
    await press(/^Banana, raw/);
    expect(await screen.findByRole('button', { name: /^Banana, raw, 126 g/ })).toBeOnTheScreen();
    // Once there is food to check, the failure has nothing left to say.
    expect(screen.queryByText(DAILY_LIMIT)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Add to diary' })).toBeEnabled();
    expect(api.describe).toHaveBeenCalledTimes(1);
  });
});
