import { fireEvent, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { PRIVACY_SUMMARY, PRIVACY_UPDATED, PROJECT_URL } from '@/features/legal/privacy-policy';
import { ADULT, goBack, openApp, press } from './support/open-app';

// “How it works” and the privacy notes, and the links in them that lead out of the app.

const HOW_IT_WORKS = 'How it works, Estimates, sources and support';
const PRIVACY = 'Privacy, What stays on your phone and what is sent';
const PROJECT_PAGE = 'Project page, Questions and source code';
const NOT_OPENED = 'The page could not be opened';
const SOURCES = [
  ['USDA FoodData Central, Food values, public domain', 'https://fdc.nal.usda.gov/'],
  ['Open Food Facts, Packaged products, Open Database License (ODbL)', 'https://world.openfoodfacts.org/'],
  ['Mifflin-St Jeor formula, Suggests a daily target, published in 1990', 'https://pubmed.ncbi.nlm.nih.gov/2305711/'],
  ['Find a Helpline, Free, confidential support near you', 'https://findahelpline.com/'],
] as const;

// The phone's browser. No test opens a real page.
let openURL: jest.SpyInstance;
beforeEach(() => {
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});
afterEach(() => openURL.mockRestore());

describe('“How it works”', () => {
  it('opens from the settings, and the way back leads to them again', async () => {
    await openApp(ADULT, '/settings');
    await press(HOW_IT_WORKS);
    expect(await screen.findByText('How an estimate is made')).toBeOnTheScreen();
    expect(screen.getByText('Please note')).toBeOnTheScreen();
    expect(screen.getByText('Platewise gives estimates, not medical advice.')).toBeOnTheScreen();
    expect(screen.getByText('Sources and support')).toBeOnTheScreen();

    await goBack();
    expect(await screen.findByRole('switch', { name: 'Hide numbers' })).toBeOnTheScreen();
    expect(screen.queryByText('How an estimate is made')).toBeNull();
  });

  it('leaves no word alone on the last line of a text', async () => {
    await openApp(ADULT, '/about');
    for (const text of [
      /^AI names the foods/,
      /^The calories then come from/,
      /^Each item shows its source/,
      'The range shows how unsure the amount is.',
      /^A picture can’t show weight/,
      'Platewise gives estimates, not medical advice.',
      /^Don’t use it to dose insulin/,
      /^If counting starts to feel stressful/,
    ]) {
      expect(await screen.findByText(text)).toHaveProp('textBreakStrategy', 'balanced');
    }
  });

  it.each(SOURCES)('opens “%s” in the browser', async (link, url) => {
    await openApp(ADULT, '/about');
    await fireEvent.press(await screen.findByRole('link', { name: link }));
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(url);
    expect(screen.queryByText(NOT_OPENED)).toBeNull();
  });

  it('shows the address when a page cannot be opened', async () => {
    openURL.mockRejectedValue(new Error('no browser on this phone'));
    await openApp(ADULT, '/about');
    await fireEvent.press(await screen.findByRole('link', { name: SOURCES[2][0] }));
    expect(await screen.findByText(NOT_OPENED)).toBeOnTheScreen();
    expect(screen.getByText(SOURCES[2][1])).toBeOnTheScreen();

    await press('OK');
    expect(screen.queryByText(NOT_OPENED)).toBeNull();
    expect(screen.getByText('How an estimate is made')).toBeOnTheScreen();
  });

  it('leads on to the privacy notes', async () => {
    await openApp(ADULT, '/settings');
    await press(HOW_IT_WORKS);
    await press(PRIVACY);
    expect(await screen.findByText(`Last updated ${PRIVACY_UPDATED}`)).toBeOnTheScreen();

    await goBack();
    expect(await screen.findByText('How an estimate is made')).toBeOnTheScreen();
  });
});

describe('the privacy notes', () => {
  it('open from the settings with what matters most at the top', async () => {
    await openApp(ADULT, '/settings');
    await press(PRIVACY);
    expect(await screen.findByText(`Last updated ${PRIVACY_UPDATED}`)).toBeOnTheScreen();
    expect(screen.getByText('In short')).toBeOnTheScreen();
    for (const point of PRIVACY_SUMMARY) expect(screen.getByText(point)).toBeOnTheScreen();

    await goBack();
    expect(await screen.findByRole('switch', { name: 'Hide numbers' })).toBeOnTheScreen();
  });

  it('leave no word alone on the last line of a short text, and do without that in a long one', async () => {
    await openApp(ADULT, '/privacy');
    // The last of these is the longest that still counts as short, and the one below the shortest that does not.
    for (const text of [...PRIVACY_SUMMARY, /^You do not need an account/, /^Platewise gives estimates, not medical advice\. Do not use it/]) {
      expect(await screen.findByText(text)).toHaveProp('textBreakStrategy', 'balanced');
    }
    expect(screen.getByText(/^Anthropic handles what it receives/)).not.toHaveProp('textBreakStrategy', 'balanced');
  });

  it('open the project page in the browser', async () => {
    await openApp(ADULT, '/privacy');
    await fireEvent.press(await screen.findByRole('link', { name: PROJECT_PAGE }));
    expect(openURL).toHaveBeenCalledTimes(1);
    expect(openURL).toHaveBeenCalledWith(PROJECT_URL);
    expect(screen.queryByText(NOT_OPENED)).toBeNull();
  });

  it('show the address of the project page when it cannot be opened', async () => {
    openURL.mockRejectedValue(new Error('no browser on this phone'));
    await openApp(ADULT, '/privacy');
    await fireEvent.press(await screen.findByRole('link', { name: PROJECT_PAGE }));
    expect(await screen.findByText(NOT_OPENED)).toBeOnTheScreen();
    expect(screen.getByText(PROJECT_URL)).toBeOnTheScreen();

    await press('OK');
    expect(screen.queryByText(NOT_OPENED)).toBeNull();
    expect(screen.getByRole('link', { name: PROJECT_PAGE })).toBeOnTheScreen();
  });
});
