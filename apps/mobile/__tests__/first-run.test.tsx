import { act, fireEvent, screen } from '@testing-library/react-native';
import { DeviceEventEmitter, Dimensions } from 'react-native';
import { DEFAULT_SETTINGS } from '@/data/settings-repository';
import { openApp, press, reopenApp, scrollsWithThePage, type } from './support/open-app';

// The first minutes with the app: one question about age, and what follows from the answer.

describe('the age question', () => {
  it('waits for an answer before it lets anyone continue', async () => {
    await openApp({});
    expect(await screen.findByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(screen.getByText('Your answer stays on this phone.')).toBeOnTheScreen();
    expect(screen.queryByText('Enter your age in years')).toBeNull();
  });

  it.each(['0', '121', 'abc', '25.125'])('says what to enter for “%s” and keeps Continue disabled', async (answer) => {
    const { settings } = await openApp({});
    await type('How old are you?', answer);
    expect(await screen.findByText('Enter your age in years')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    expect(await settings.load()).toMatchObject({ ageGate: 'unknown' });
  });

  it('takes the message back once the answer is an age', async () => {
    await openApp({});
    await type('How old are you?', '0');
    expect(await screen.findByText('Enter your age in years')).toBeOnTheScreen();

    await type('How old are you?', '34');
    expect(screen.queryByText('Enter your age in years')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();

    // An empty field is not a wrong answer, only no answer yet.
    await type('How old are you?', '');
    expect(screen.queryByText('Enter your age in years')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });

  it('takes an age in the digits of the language the phone is set to', async () => {
    const { settings } = await openApp({});
    // 35 in Arabic digits.
    await type('How old are you?', '\u0663\u0665');
    expect(screen.queryByText('Enter your age in years')).toBeNull();
    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await settings.load()).toMatchObject({ ageGate: 'adult' });
  });

  // The 3 of 34 would be an age of its own, and lead an adult to the page for minors, from where nothing leads back.
  it.each(['1', '3', '9'])('does not take “%s” for the answer, and says nothing about it while more may follow', async (digit) => {
    const { settings } = await openApp({});
    await type('How old are you?', digit);
    expect(screen.queryByText('Enter your age in years')).toBeNull();
    expect(screen.getByText('Your answer stays on this phone.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();

    await type('How old are you?', `${digit}4`);
    expect(screen.queryByText('Enter your age in years')).toBeNull();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
    expect(await settings.load()).toMatchObject({ ageGate: 'unknown' });
  });

  it.each([
    ['the field is left', () => fireEvent(screen.getByLabelText('How old are you?'), 'blur')],
    ['the keyboard is put away, which on Android leaves the cursor in the field', () => act(async () => DeviceEventEmitter.emit('keyboardDidHide'))],
  ])('says what to enter instead of one digit once %s', async (_, stopTyping) => {
    await openApp({});
    await type('How old are you?', '3');
    await stopTyping();
    expect(screen.getByText('Enter your age in years')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();

    await type('How old are you?', '34');
    expect(screen.queryByText('Enter your age in years')).toBeNull();
    // Somebody is typing again, so a digit that is taken back is no reason for the message either.
    await type('How old are you?', '3');
    expect(screen.queryByText('Enter your age in years')).toBeNull();
  });
});

describe('the welcome screen', () => {
  const WINDOW = Dimensions.get('window');
  const setWindow = (width: number, height: number, fontScale: number) =>
    Dimensions.set({ window: { ...WINDOW, width, height, fontScale }, screen: Dimensions.get('screen') });
  afterEach(() => Dimensions.set({ window: WINDOW, screen: Dimensions.get('screen') }));

  // In view all the time where that leaves room to read what the app is, which it does on every phone with text of the usual size.
  it.each([
    [411, 914, 1, 'below the page, always in view'],
    [411, 914, 2, 'below the page, always in view'],
    [360, 800, 2, 'below the page, always in view'],
    [360, 640, 1.3, 'below the page, always in view'],
    [320, 568, 1, 'below the page, always in view'],
    [360, 640, 2, 'at the end of the page'],
    [320, 568, 1.3, 'at the end of the page'],
  ])('on a phone %d by %d with text at %d times its size asks its question %s', async (width, height, fontScale, place) => {
    setWindow(width, height, fontScale);
    const { settings } = await openApp({});
    const field = await screen.findByLabelText('How old are you?');
    const isPartOfThePage = place === 'at the end of the page';
    expect(scrollsWithThePage(field)).toBe(isPartOfThePage);
    expect(scrollsWithThePage(screen.getByRole('button', { name: 'Continue' }))).toBe(isPartOfThePage);
    expect(scrollsWithThePage(screen.getByRole('link', { name: /Privacy$/ }))).toBe(isPartOfThePage);
    // What the app stands for is read before the question, in both.
    expect(scrollsWithThePage(screen.getByLabelText(/^No account, no ads\./))).toBe(true);

    await type('How old are you?', '34');
    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await settings.load()).toMatchObject({ ageGate: 'adult' });
  });

  it('keeps the answer when larger text moves the question into the page', async () => {
    setWindow(360, 640, 1);
    await openApp({});
    await type('How old are you?', '34');
    await act(async () => setWindow(360, 640, 2));
    const field = screen.getByLabelText('How old are you?');
    expect(scrollsWithThePage(field)).toBe(true);
    expect(field).toHaveDisplayValue('34');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('leaves no word alone on the last line of its short texts', async () => {
    await openApp({});
    for (const text of [
      'Take a photo, share a screenshot or type what you had. You check the result before it is saved.',
      'AI drafts the meal. The calories come from a food database.',
      'Estimates show a range, never false precision.',
      'Your diary is stored on this phone. Export or delete it at any time.',
    ]) {
      expect(await screen.findByText(text)).toHaveProp('textBreakStrategy', 'balanced');
    }
  });
});

describe('an answer that the phone cannot store', () => {
  it('is said to be lost, and is still in the field for a second try', async () => {
    const { settings } = await openApp({});
    jest.spyOn(settings, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    await type('How old are you?', '34');
    await press('Continue');
    expect(await screen.findByText('That could not be saved')).toBeOnTheScreen();
    expect(screen.getByText('Please try again.')).toBeOnTheScreen();

    await press('OK');
    expect(screen.queryByText('That could not be saved')).toBeNull();
    expect(screen.getByLabelText('How old are you?')).toHaveDisplayValue('34');
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);

    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(await settings.load()).toMatchObject({ ageGate: 'adult' });
  });
});

describe('someone under 18', () => {
  it.each(['10', '17'])('is kept out at the age of %s, with nothing left to press', async (age) => {
    const { settings } = await openApp({});
    await type('How old are you?', age);
    await press('Continue');
    expect(await screen.findByText('Platewise is made for adults')).toBeOnTheScreen();
    expect(screen.queryByLabelText('How old are you?')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Diary' })).toBeNull();
    expect(await settings.load()).toMatchObject({ ageGate: 'minor' });
  });

  it('stays out when the app is opened again, on any screen', async () => {
    const first = await openApp({});
    await type('How old are you?', '17');
    await press('Continue');
    expect(await screen.findByText('Platewise is made for adults')).toBeOnTheScreen();

    const second = await reopenApp(first);
    expect(await screen.findByText('Platewise is made for adults')).toBeOnTheScreen();
    expect(screen.queryByLabelText('How old are you?')).toBeNull();

    await reopenApp(second, '/settings');
    expect(await screen.findByText('Platewise is made for adults')).toBeOnTheScreen();
    expect(screen.queryByText('Hide numbers')).toBeNull();
  });
});

describe('an adult', () => {
  it('goes on to the diary', async () => {
    const { settings } = await openApp({});
    await type('How old are you?', '18');
    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Diary' })).toBeSelected();
    expect(screen.queryByLabelText('How old are you?')).toBeNull();
    // Only the answer to "adult or not" is kept, never the age itself.
    expect(await settings.load()).toEqual({ ...DEFAULT_SETTINGS, ageGate: 'adult' });
  });

  it('is not asked again when the app is opened again', async () => {
    const first = await openApp({});
    await type('How old are you?', '52');
    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();

    await reopenApp(first);
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByLabelText('How old are you?')).toBeNull();
  });
});
