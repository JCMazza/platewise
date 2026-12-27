import { manualTarget, suggestTarget, toDay, type BodyProfile } from '@platewise/core';
import { defaultScheduler, notifyManager } from '@tanstack/react-query';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { AccessibilityInfo, DeviceEventEmitter } from 'react-native';
import type { TestInstance } from 'test-renderer';
import { palettes } from '@/ui/theme';
import { deferred, meal } from './support/fakes';
import { ADULT, aMomentPasses, choose, openApp, openTab, press, reopenApp, scrollsWithThePage, type, waitUntilGone } from './support/open-app';

// The daily target: optional, suggested from a few details or typed in, and removable again.
// Thousands are matched with any separator, because the phone decides how numbers are written.
// How height and weight are written in the two systems of units is in body-form.test.ts.

const TODAY = toDay(new Date());
const PROFILE: BodyProfile = { age: 34, sex: 'female', heightCm: 175, weightKg: 70, activity: 'light', goal: 'maintain' };
const CHECK_DETAILS = 'Please check your age, height and weight. The formula only works for adults and typical values.';
const ADVICE = 'If you are pregnant, breastfeeding, have a health condition or have had an eating disorder, please talk to a doctor or dietitian first.';

/** The button in the footer names the number it takes. While there is none to take it says “Use this target”. */
const USE_2010 = /^Use 2.010 kcal a day$/;
const USE_2200 = /^Use 2.200 kcal a day$/;

/** Gives the answers of `PROFILE`, in kilograms and centimetres. The formula makes 2,010 kcal of them. */
async function fillIn() {
  await type('Age', '34');
  await type('Weight (kg)', '70');
  await type('Height (cm)', '175');
  await choose('Female');
  await choose('Lightly active');
  await choose('Stay as I am');
}

/** Makes the phone take its time: nothing is stored until the test says `finish`. */
function storeSlowly({ settings }: Awaited<ReturnType<typeof openApp>>) {
  const waiting = deferred<void>();
  const store = settings.save.bind(settings);
  const save = jest.spyOn(settings, 'save').mockImplementation(async (next) => {
    await waiting.promise;
    await store(next);
  });
  return { save, finish: () => act(async () => waiting.resolve()) };
}

describe('a stored target', () => {
  /** 5 ft and 111 lb. The fields show 152 cm and 50.3 kg, and the formula makes 1,540 kcal of those instead of 1,550. */
  const GIVEN_IN_POUNDS: BodyProfile = { age: 34, sex: 'female', heightCm: 60 * 2.54, weightKg: 111 * 0.45359237, activity: 'light', goal: 'maintain' };
  const USE_1550 = /^Use 1.550 kcal a day$/;

  it('is what the form opens on, in either units, although its fields are rounded', async () => {
    await openApp({ ...ADULT, profile: GIVEN_IN_POUNDS }, '/target');
    expect(await screen.findByRole('button', { name: USE_1550 })).toBeOnTheScreen();
    expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('152');
    expect(screen.getByLabelText('Weight (kg)')).toHaveDisplayValue('50.3');

    await choose('lb, ft');
    expect(screen.getByRole('button', { name: USE_1550 })).toBeOnTheScreen();
    expect(screen.getByLabelText('Weight (lb)')).toHaveDisplayValue('111');
    await choose('kg, cm');
    expect(screen.getByRole('button', { name: USE_1550 })).toBeOnTheScreen();
  });

  it('keeps the height and the weight as they were given when something else is changed', async () => {
    const { settings } = await openApp({ ...ADULT, profile: GIVEN_IN_POUNDS }, '/target');
    await choose('Active');
    await press(/^Use .* kcal a day$/);
    await waitUntilGone(/^Use .* kcal a day$/);
    expect((await settings.load()).profile).toEqual({ ...GIVEN_IN_POUNDS, activity: 'moderate' });
  });
});

describe('a suggested target', () => {
  it('comes from a few details, and the diary then compares the day with it', async () => {
    const { settings } = await openApp(ADULT, '/', [meal('x', { day: TODAY })]);
    expect(await screen.findByLabelText('100 kcal, 1 meal')).toBeOnTheScreen();
    await press('Set a target');
    expect(await screen.findByText('Optional. The diary works just as well without a target.')).toBeOnTheScreen();

    await fillIn();
    expect(await screen.findByText(/^About 2.010 kcal a day$/)).toBeOnTheScreen();

    await press(USE_2010);
    await waitUntilGone(USE_2010);
    expect(await screen.findByLabelText(/^100 kcal of about 2.010 kcal, 1 meal$/)).toBeOnTheScreen();
    expect(screen.getByText(/^of about 2.010$/)).toBeOnTheScreen();
    // The ring is a picture of the sentence above, so screen readers skip it.
    expect(screen.getByText('5%', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Set a target' })).toBeNull();
    expect(await settings.load()).toMatchObject({ target: { kcal: 2010, origin: 'calculated' }, profile: PROFILE });
  });

  it('waits for the whole form, and asks to check details the formula cannot use', async () => {
    await openApp(ADULT, '/target');
    // The step forward is there from the start, and cannot be taken before there is a target to take.
    expect(await screen.findByRole('button', { name: 'Use this target' })).toBeDisabled();
    await type('Age', '34');
    await type('Weight (kg)', '70');
    await type('Height (cm)', '175');
    await choose('Female');
    await choose('Lightly active');
    expect(screen.queryByText('Suggested target')).toBeNull();
    expect(screen.queryByText(CHECK_DETAILS)).toBeNull();
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();

    await choose('Stay as I am');
    expect(await screen.findByText('Suggested target')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: USE_2010 })).toBeEnabled();

    await type('Age', '12');
    expect(await screen.findByText(CHECK_DETAILS)).toBeOnTheScreen();
    expect(screen.queryByText('Suggested target')).toBeNull();
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();
  });

  it('takes pounds, feet and inches as well', async () => {
    const { settings } = await openApp(ADULT, '/', [meal('x', { day: TODAY })]);
    await press('Set a target');
    await choose('lb, ft');
    await type('Age', '34');
    await type('Weight (lb)', '154');
    await type('Height (ft)', '5');
    // Next to the feet a short label is enough to read. Heard on its own, the field says what it is for.
    expect(screen.getByText('and (in)')).toBeOnTheScreen();
    expect(screen.queryByLabelText('and (in)')).toBeNull();
    await type('Height, inches', '9');
    await choose('Female');
    await choose('Lightly active');
    await choose('Stay as I am');
    // 154 lb and 5 ft 9 in are 69.9 kg and 175.3 cm: the same suggestion as for 70 kg and 175 cm.
    expect(await screen.findByText(/^About 2.010 kcal a day$/)).toBeOnTheScreen();

    await press(USE_2010);
    await waitUntilGone(USE_2010);
    expect(await screen.findByLabelText(/^100 kcal of about 2.010 kcal, 1 meal$/)).toBeOnTheScreen();
    expect((await settings.load()).profile).toMatchObject({ age: 34, heightCm: expect.closeTo(175.26, 1), weightKg: expect.closeTo(69.85, 1) });
  });

  it('writes height and weight in the other units when those are chosen, and loses nothing on the way back', async () => {
    await openApp(ADULT, '/target');
    await fillIn();
    expect(await screen.findByText(/^About 2.010 kcal a day$/)).toBeOnTheScreen();

    await choose('lb, ft');
    expect(screen.getByLabelText('Weight (lb)')).toHaveDisplayValue('154.3');
    expect(screen.getByLabelText('Height (ft)')).toHaveDisplayValue('5');
    expect(screen.getByLabelText('Height, inches')).toHaveDisplayValue('8.9');
    expect(screen.getByLabelText('Age')).toHaveDisplayValue('34');
    // It is the same body, so the suggestion stays.
    expect(screen.getByText(/^About 2.010 kcal a day$/)).toBeOnTheScreen();

    await choose('kg, cm');
    expect(screen.getByLabelText('Weight (kg)')).toHaveDisplayValue('70');
    expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('175');
    expect(screen.getByText(/^About 2.010 kcal a day$/)).toBeOnTheScreen();
  });

  it('is called an estimate from a formula, which a number that is typed in is not', async () => {
    await openApp(ADULT, '/target');
    expect(await screen.findByText(`An estimate from the Mifflin-St Jeor formula, not medical advice. ${ADVICE}`)).toBeOnTheScreen();

    await choose('I have a number');
    expect(screen.getByText(`Not medical advice. ${ADVICE}`)).toBeOnTheScreen();
    expect(screen.queryByText(/formula/)).toBeNull();
  });
});

// Beside a suggestion stands what it takes to stay as one is, to compare the two. Where both are the same number it is left out,
// unless somebody asked to lose weight: then it is what explains the number.
// The notes stand there as well, and each has to be true next to those numbers and next to the other note.
describe('what is said about a suggestion', () => {
  const RAISED = 'We raised this to the lowest amount we suggest without medical supervision.';
  const LOSS_NOT_ADVISED =
    'Losing weight is not advised at your height and weight, so we do not suggest a target for it. A doctor can help if you see it differently.';
  /** Needs so little that every suggestion is raised to the lowest one. */
  const SMALL: BodyProfile = { age: 70, sex: 'female', heightCm: 150, weightKg: 50, activity: 'low', goal: 'lose' };

  it.each<[string, BodyProfile, { title: RegExp; numbers: RegExp; notes: string[] }]>([
    [
      'staying as one is: that number is the suggestion',
      PROFILE,
      { title: /^About 2.010 kcal a day$/, numbers: /^Protein 84 g, carbs 268 g, fat 67 g\.$/, notes: [] },
    ],
    [
      'losing slowly',
      { ...PROFILE, goal: 'lose' },
      {
        title: /^About 1.570 kcal a day$/,
        numbers: /^Protein 112 g, carbs 164 g, fat 52 g\. Staying as you are takes about 2.010 kcal\.$/,
        notes: [],
      },
    ],
    [
      'gaining',
      { ...PROFILE, goal: 'gain' },
      {
        title: /^About 2.290 kcal a day$/,
        numbers: /^Protein 112 g, carbs 290 g, fat 76 g\. Staying as you are takes about 2.010 kcal\.$/,
        notes: [],
      },
    ],
    [
      'losing, raised to a number that still is less than staying takes',
      { ...SMALL, weightKg: 60, activity: 'light' },
      {
        title: /^About 1.200 kcal a day$/,
        numbers: /^Protein 96 g, carbs 114 g, fat 40 g\. Staying as you are takes about 1.410 kcal\.$/,
        notes: [RAISED],
      },
    ],
    [
      'losing, raised to a number above what staying takes',
      SMALL,
      {
        title: /^About 1.200 kcal a day$/,
        numbers: /^Protein 80 g, carbs 130 g, fat 40 g\. Staying as you are takes about 1.110 kcal\.$/,
        notes: [RAISED],
      },
    ],
    [
      'losing, raised to just what staying takes',
      { ...SMALL, age: 60, heightCm: 152, weightKg: 51 },
      { title: /^About 1.200 kcal a day$/, numbers: /^Protein 82 g, carbs 128 g, fat 40 g\.$/, notes: [RAISED] },
    ],
    [
      'losing where that is not advised',
      { ...PROFILE, weightKg: 50, goal: 'lose' },
      {
        title: /^About 1.740 kcal a day$/,
        numbers: /^Protein 60 g, carbs 245 g, fat 58 g\. Staying as you are takes about 1.740 kcal\.$/,
        notes: [LOSS_NOT_ADVISED],
      },
    ],
    [
      'losing where that is not advised, and raised above what staying takes',
      { ...SMALL, weightKg: 40 },
      {
        title: /^About 1.200 kcal a day$/,
        numbers: /^Protein 48 g, carbs 162 g, fat 40 g\. Staying as you are takes about 990 kcal\.$/,
        notes: [LOSS_NOT_ADVISED, RAISED],
      },
    ],
  ])('%s', async (_, profile, { title, numbers, notes }) => {
    await openApp({ ...ADULT, profile }, '/target');
    expect(await screen.findByText(title)).toBeOnTheScreen();
    expect(screen.getByText(/^Protein /)).toHaveTextContent(numbers);
    expect([LOSS_NOT_ADVISED, RAISED].filter((note) => screen.queryByText(note))).toEqual(notes);
    expect(screen.queryAllByText(/^(Losing weight|We raised) /)).toHaveLength(notes.length);
  });
});

// “70.125” may be 70 kg or 70 tonnes. The form does not guess, and the field itself says what to enter.
describe('a height or a weight that cannot be read', () => {
  it.each([
    ['kg, cm', 'Weight (kg)', '70.125', 'Enter 70125 or 70.13', '70.13'],
    ['lb, ft', 'Weight (lb)', '15.435', 'Enter 15435 or 15.44', '154.35'],
    ['lb, ft', 'Height, inches', '8,875', 'Enter 8875 or 8,88', '8,88'],
  ])('is asked for again below its field when there are two ways to read it: %s, %s', async (units, field, text, message, answer) => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    await choose(units);
    expect(screen.getByRole('button', { name: USE_2010 })).toBeEnabled();

    await type(field, text);
    expect(screen.getByText(message)).toBeOnTheScreen();
    expect(screen.getByLabelText(field)).toHaveProp('accessibilityHint', message);
    expect(screen.queryByText('Suggested target')).toBeNull();
    // The notice for numbers that are out of range has nothing to add.
    expect(screen.queryByText(CHECK_DETAILS)).toBeNull();
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();

    await type(field, answer);
    expect(screen.queryByText(/^Enter /)).toBeNull();
    expect(screen.getByRole('button', { name: USE_2010 })).toBeEnabled();
  });

  // A height in meters is the likely reason. The form would take neither 1755 nor 1.76 centimeters.
  it.each([
    ['Height (cm)', '1.755', '175'],
    ['Age', '25.125', '34'],
  ])('is not asked for in two ways that are both wrong: %s', async (field, text, answer) => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    await type(field, text);
    expect(screen.queryByText(/^Enter /)).toBeNull();
    expect(screen.getByText(CHECK_DETAILS)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();

    await type(field, answer);
    expect(screen.queryByText(CHECK_DETAILS)).toBeNull();
    expect(screen.getByRole('button', { name: /^Use .* a day$/ })).toBeEnabled();
  });

  it('is left alone while it may still become a number, and asked for once its field is left', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    await type('Weight (kg)', '.');
    expect(screen.queryByText('Please enter a number')).toBeNull();
    // Somebody types in the other field by then, and not in this one.
    await fireEvent(screen.getByLabelText('Weight (kg)'), 'blur');
    expect(screen.getByText('Please enter a number')).toBeOnTheScreen();
    await type('Height (cm)', '180');
    expect(screen.getByText('Please enter a number')).toBeOnTheScreen();

    await type('Weight (kg)', '70');
    expect(screen.queryByText('Please enter a number')).toBeNull();
    // An empty field is no wrong answer, only none.
    await type('Weight (kg)', '');
    await fireEvent(screen.getByLabelText('Weight (kg)'), 'blur');
    expect(screen.queryByText('Please enter a number')).toBeNull();
  });

  // Jest lays nothing out. Two fields in a row stand on its lower edge, where words below one of them would push the other one down.
  it('does not move the field beside it', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    const row = (await screen.findByLabelText('Weight (kg)')).parent!.parent!.parent!.parent!;
    expect(within(row).getByLabelText('Age')).toBeOnTheScreen();
    expect(row).toHaveStyle({ flexDirection: 'row', alignItems: 'flex-end' });
    await type('Weight (kg)', '70.125');
    expect(row).toHaveStyle({ flexDirection: 'row', alignItems: 'flex-start' });
  });
});

describe('the texts of the screen', () => {
  it('leave no word alone on the last line', async () => {
    const profile: BodyProfile = { age: 70, sex: 'female', heightCm: 150, weightKg: 40, activity: 'low', goal: 'lose' };
    await openApp({ ...ADULT, profile }, '/target');
    for (const text of [/^Optional\./, /^Protein 48 g/, /^Losing weight is not advised/, /^We raised this/]) {
      expect(await screen.findByText(text)).toHaveProp('textBreakStrategy', 'balanced');
    }

    await choose('I have a number');
    await type('Calories a day (kcal)', '2200');
    expect(screen.getByText(/^This also sets/)).toHaveProp('textBreakStrategy', 'balanced');
  });
});

// The form is longer than the screen and its answer comes last, so the button that takes the
// answer is not part of it: it stays in view below, as the step forward does on every form.
describe('the button that takes the target', () => {
  it('is one button below the form, whichever way the target is set', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    expect(scrollsWithThePage(await screen.findByText(/^About 2.010 kcal a day$/))).toBe(true);
    // `getByRole` also says that there is no second one.
    expect(scrollsWithThePage(screen.getByRole('button', { name: /^Use / }))).toBe(false);
    expect(screen.getByRole('button', { name: /^Use / })).toBeEnabled();

    await choose('I have a number');
    expect(scrollsWithThePage(screen.getByLabelText('Calories a day (kcal)'))).toBe(true);
    expect(scrollsWithThePage(screen.getByRole('button', { name: /^Use / }))).toBe(false);
    expect(screen.getByRole('button', { name: /^Use / })).toBeDisabled();
  });

  // The number itself can be out of view: the suggestion comes last in a long form, and the keyboard takes half the screen.
  it('names the number it takes, a suggested one as well as a typed one', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    expect(await screen.findByRole('button', { name: USE_2010 })).toBeEnabled();
    await choose('Active');
    expect(screen.getByRole('button', { name: /^Use 2.270 kcal a day$/ })).toBeEnabled();

    await choose('I have a number');
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();
    await type('Calories a day (kcal)', '2200');
    expect(screen.getByRole('button', { name: USE_2200 })).toBeEnabled();
  });

  it('keeps the number to itself for someone who hides numbers', async () => {
    await openApp({ ...ADULT, profile: PROFILE, hideNumbers: true }, '/target');
    expect(await screen.findByRole('button', { name: 'Use this target' })).toBeEnabled();
    await choose('I have a number');
    await type('Calories a day (kcal)', '2200');
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeEnabled();
  });

  it('shows that the target is being stored, and stores it once', async () => {
    const fixture = await openApp(ADULT, '/', [meal('x', { day: TODAY })]);
    await press('Set a target');
    await choose('I have a number');
    await type('Calories a day (kcal)', '2200');

    const storage = storeSlowly(fixture);
    await press(USE_2200);
    expect(await screen.findByRole('button', { name: USE_2200, busy: true })).toBeDisabled();
    await press(USE_2200);

    await storage.finish();
    await waitUntilGone(USE_2200);
    expect(await screen.findByLabelText(/^100 kcal of about 2.200 kcal, 1 meal$/)).toBeOnTheScreen();
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect((await fixture.settings.load()).target).toMatchObject({ kcal: 2200 });
  });

  it('says so when the target could not be stored, and keeps the form for another try', async () => {
    const { settings } = await openApp({ ...ADULT, profile: PROFILE }, '/target');
    jest.spyOn(settings, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    await press(USE_2010);
    expect(await screen.findByText('That could not be saved')).toBeOnTheScreen();
    await press('OK');
    expect(screen.queryByText('That could not be saved')).toBeNull();
    expect((await settings.load()).target).toBeNull();

    await press(USE_2010);
    await waitUntilGone(USE_2010);
    expect((await settings.load()).target).toMatchObject({ kcal: 2010 });
  });

  it('keeps what was given one way while the other way is showing', async () => {
    await openApp(ADULT, '/target');
    await type('Age', '34');
    await choose('Lightly active');
    await choose('I have a number');
    await type('Calories a day (kcal)', '2200');

    await choose('Suggest one');
    expect(screen.getByLabelText('Age')).toHaveDisplayValue('34');
    expect(screen.getByRole('radio', { name: 'Lightly active' })).toBeChecked();
    // Nothing is suggested yet, so the number that is out of sight cannot be taken from here.
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();

    await choose('I have a number');
    expect(screen.getByLabelText('Calories a day (kcal)')).toHaveDisplayValue('2200');
    expect(screen.getByRole('button', { name: USE_2200 })).toBeEnabled();
  });
});

describe('a target that is typed in', () => {
  it('is taken from the lowest number the app supports, and shows in the diary and the settings', async () => {
    const { settings } = await openApp(ADULT, '/settings');
    await press('Daily target, Not set');
    await choose('I have a number');
    expect(await screen.findByRole('button', { name: 'Use this target' })).toBeDisabled();
    expect(screen.getByText(/^The lowest target we support is 1.500 kcal\. Going lower needs medical supervision\.$/)).toBeOnTheScreen();

    await type('Calories a day (kcal)', '1200');
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();
    expect(screen.queryByText(/^This also sets/)).toBeNull();

    // The diary will compare the day with three more numbers, which nobody typed. They are named before they are set.
    await type('Calories a day (kcal)', '2200');
    expect(screen.getByText('This also sets protein 110 g, carbs 276 g and fat 73 g, a common balance of the three.')).toBeOnTheScreen();
    await press(USE_2200);
    await waitUntilGone(USE_2200);
    expect(await screen.findByRole('button', { name: /^Daily target, 2.200 kcal$/ })).toBeOnTheScreen();
    expect((await settings.load()).target).toMatchObject({ kcal: 2200, protein: 110, carbs: 276, fat: 73, origin: 'manual' });

    await openTab('Diary');
    expect(await screen.findByLabelText(/^0 kcal of about 2.200 kcal, 0 meals$/)).toBeOnTheScreen();
  });
});

describe('a typed number that cannot be a target', () => {
  const FIELD = 'Calories a day (kcal)';
  const HINT = /^The lowest target we support is 1.500 kcal\. Going lower needs medical supervision\.$/;
  const TOO_LOW = /^Enter 1.500 kcal or more\. Going lower needs medical supervision\.$/;
  const TOO_HIGH = /^Enter 10.000 kcal or less\. That is the highest target we support\.$/;

  /** The form for a number of one's own. The lowest one is 1,500 kcal while the app does not know the sex. */
  async function openForm(settings: Parameters<typeof openApp>[0] = {}) {
    await openApp({ ...ADULT, ...settings }, '/target');
    await choose('I have a number');
  }

  /** The words below the field, and the red edge around it. */
  function expectProblem(words: RegExp | null) {
    const box = screen.getByLabelText(FIELD).parent;
    if (words) {
      expect(screen.getByText(words)).toBeOnTheScreen();
      expect(box).toHaveStyle({ borderColor: palettes.light.danger });
    } else {
      expect(screen.queryByText(/^Enter /)).toBeNull();
      expect(box).not.toHaveStyle({ borderColor: palettes.light.danger });
    }
  }

  it('is left alone while it may still become one', async () => {
    await openForm();
    for (const text of ['', '1', '12', '120', '900']) {
      await type(FIELD, text);
      expectProblem(null);
      expect(screen.getByText(HINT)).toBeOnTheScreen();
    }
  });

  it.each([
    ['1000', TOO_LOW],
    ['1499', TOO_LOW],
    ['10001', TOO_HIGH],
  ])('says what to enter as soon as another digit cannot help: %s', async (text, words) => {
    await openForm();
    await type(FIELD, text);
    expectProblem(words);
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();
  });

  it('is told from the lowest and the highest target, which can be taken', async () => {
    await openForm({ profile: PROFILE });
    await type(FIELD, '1199');
    expectProblem(/^Enter 1.200 kcal or more\./);
    await type(FIELD, '1200');
    expectProblem(null);
    expect(screen.getByRole('button', { name: /^Use 1.200 kcal a day$/ })).toBeEnabled();
    await type(FIELD, '10000');
    expectProblem(null);
    expect(screen.getByRole('button', { name: /^Use 10.000 kcal a day$/ })).toBeEnabled();
  });

  it('says what to enter once the field is left, and not while it is typed in again', async () => {
    await openForm();
    await type(FIELD, '900');
    await fireEvent(screen.getByLabelText(FIELD), 'blur');
    expectProblem(TOO_LOW);

    await type(FIELD, '90');
    expectProblem(null);
    // Nobody is typing any more when the form comes back into view.
    await choose('Suggest one');
    await choose('I have a number');
    expectProblem(TOO_LOW);
  });

  it('says what to enter once the keyboard is put away, which on Android leaves the cursor in the field', async () => {
    await openForm();
    await type(FIELD, '900');
    await act(async () => DeviceEventEmitter.emit('keyboardDidHide'));
    expectProblem(TOO_LOW);
  });

  it('is not called too low on its way to a target with a comma in it', async () => {
    await openForm();
    for (const text of ['2', '2,', '2,2', '2,20', '2,200']) {
      await type(FIELD, text);
      expectProblem(null);
    }
    expect(screen.getByRole('button', { name: USE_2200 })).toBeEnabled();
  });

  // “2,225” could be 2.225 as well, but never as a target. So only the other way to read it is worth typing.
  it('is asked for without its sign when that could stand for decimals', async () => {
    await openForm();
    for (const text of ['2', '2,', '2,2', '2,22']) {
      await type(FIELD, text);
      expectProblem(null);
    }
    await type(FIELD, '2,225');
    expectProblem(/^Enter 2225$/);
    expect(screen.getByRole('button', { name: 'Use this target' })).toBeDisabled();

    await type(FIELD, '2225');
    expectProblem(null);
    expect(screen.getByRole('button', { name: /^Use 2.225 kcal a day$/ })).toBeEnabled();
  });

  it('is not asked for in a way that would then be too low', async () => {
    await openForm();
    await type(FIELD, '1,234');
    expectProblem(TOO_LOW);
    await choose('Suggest one');
    await choose('Female');
    await choose('I have a number');
    expectProblem(/^Enter 1234$/);
  });

  it('is asked for in place of a text that is none, but not of an empty field', async () => {
    await openForm();
    await type(FIELD, '.');
    expect(screen.queryByText('Please enter a number')).toBeNull();
    await fireEvent(screen.getByLabelText(FIELD), 'blur');
    expect(screen.getByText('Please enter a number')).toBeOnTheScreen();
    await type(FIELD, '');
    await fireEvent(screen.getByLabelText(FIELD), 'blur');
    expect(screen.queryByText('Please enter a number')).toBeNull();
    expect(screen.getByText(HINT)).toBeOnTheScreen();
  });
});

// Both ways of setting a target go by the same lowest number. It depends on the sex, which the form of the suggestion asks for.
describe('the lowest number', () => {
  const FIELD = 'Calories a day (kcal)';
  const LOWEST_1200 = /^The lowest target we support is 1.200 kcal\./;
  const USE_1200 = /^Use 1.200 kcal a day$/;
  const USE_1350 = /^Use 1.350 kcal a day$/;

  it('goes by the sex in the form: the stored one at first, and then the one that is picked', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    await choose('I have a number');
    expect(screen.getByText(LOWEST_1200)).toBeOnTheScreen();

    await choose('Suggest one');
    await choose('Male');
    await choose('I have a number');
    expect(screen.getByText(/^The lowest target we support is 1.500 kcal\./)).toBeOnTheScreen();
    await type(FIELD, '1499');
    expect(screen.getByText(/^Enter 1.500 kcal or more\./)).toBeOnTheScreen();
  });

  it('is never above the target that is set, although the sex it was allowed for is not stored with it', async () => {
    const first = await openApp(ADULT, '/target');
    await choose('Female');
    await choose('I have a number');
    await type(FIELD, '1200');
    await press(USE_1200);
    await waitUntilGone(USE_1200);
    expect(await first.settings.load()).toMatchObject({ target: { kcal: 1200, origin: 'manual' }, profile: null });

    const second = await reopenApp(first, '/target');
    expect(await screen.findByLabelText(FIELD)).toHaveDisplayValue('1200');
    expect(screen.getByText(LOWEST_1200)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: USE_1200 })).toBeEnabled();
    await type(FIELD, '1199');
    expect(screen.getByText(/^Enter 1.200 kcal or more\./)).toBeOnTheScreen();
    await type(FIELD, '1350');
    await press(USE_1350);
    await waitUntilGone(USE_1350);

    // Without that sex 1,350 would have been too low as well. So 1,200 still is the lowest number, and not 1,350.
    await reopenApp(second, '/target');
    expect(await screen.findByLabelText(FIELD)).toHaveDisplayValue('1350');
    expect(screen.getByText(LOWEST_1200)).toBeOnTheScreen();
    await type(FIELD, '1200');
    expect(screen.queryByText(/^Enter /)).toBeNull();
    expect(screen.getByRole('button', { name: USE_1200 })).toBeEnabled();
  });
});

// Setting a target and removing it are both the end of what the screen was opened for.
describe('when a target is set or removed', () => {
  const TARGET = suggestTarget(PROFILE).target;
  const IN_SETTINGS = { set: /^Daily target, 2.010 kcal$/, removed: 'Daily target, Not set' };
  const IN_DIARY = { set: /^100 kcal of about 2.010 kcal, 1 meal$/, removed: '100 kcal, 1 meal' };
  const DIARY = [meal('x', { day: TODAY })];

  it('Settings is there again if the screen was opened from there', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/', DIARY);
    await openTab('Settings');
    await press(IN_SETTINGS.removed);
    await press(USE_2010);
    await waitUntilGone(USE_2010);
    await press(IN_SETTINGS.set);
    await press('Remove target');
    await waitUntilGone('Remove target');
    expect(await screen.findByRole('button', { name: IN_SETTINGS.removed })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeSelected();
  });

  it('the diary is there again if the screen was opened from there', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/', DIARY);
    await press('Set a target');
    await press(USE_2010);
    await waitUntilGone(USE_2010);
    expect(await screen.findByLabelText(IN_DIARY.set)).toBeOnTheScreen();
  });

  it.each([
    ['set', null, USE_2010],
    ['removed', TARGET, 'Remove target'],
  ] as const)('the diary comes up after a link that opened nothing but this screen: %s', async (done, target, button) => {
    await openApp({ ...ADULT, profile: PROFILE, target }, '/target', DIARY);
    await press(button);
    await waitUntilGone(button);
    expect(await screen.findByLabelText(IN_DIARY[done])).toBeOnTheScreen();
  });
});

describe('removing the target', () => {
  it('takes the comparison out of the diary and keeps the details for the next time', async () => {
    const target = suggestTarget(PROFILE).target;
    const { settings } = await openApp({ ...ADULT, profile: PROFILE, target }, '/', [meal('x', { day: TODAY })]);
    expect(await screen.findByLabelText(/^100 kcal of about 2.010 kcal, 1 meal$/)).toBeOnTheScreen();

    await openTab('Settings');
    await press(/^Daily target, 2.010 kcal$/);
    // The screen opens on what is set.
    expect(await screen.findByRole('radio', { name: 'Suggest one' })).toBeChecked();
    expect(screen.getByLabelText('Age')).toHaveDisplayValue('34');

    await press('Remove target');
    await waitUntilGone('Remove target');
    await openTab('Diary');
    expect(await screen.findByRole('button', { name: 'Set a target' })).toBeOnTheScreen();
    expect(screen.getByLabelText('100 kcal, 1 meal')).toBeOnTheScreen();
    expect(screen.queryByText(/^of about/)).toBeNull();
    expect(screen.queryByText('5%', { includeHiddenElements: true })).toBeNull();
    expect(await settings.load()).toMatchObject({ target: null, profile: PROFILE });

    await press('Set a target');
    expect(await screen.findByLabelText('Weight (kg)')).toHaveDisplayValue('70');
    expect(screen.getByLabelText('Height (cm)')).toHaveDisplayValue('175');
    expect(screen.getByRole('radio', { name: 'Female' })).toBeChecked();
    expect(screen.queryByRole('button', { name: 'Remove target' })).toBeNull();
  });

  it('shows the work on its own button, and no target can be set until it is done', async () => {
    const fixture = await openApp({ ...ADULT, profile: PROFILE, target: suggestTarget(PROFILE).target }, '/settings');
    await press(/^Daily target, 2.010 kcal$/);

    const storage = storeSlowly(fixture);
    await press('Remove target');
    expect(await screen.findByRole('button', { name: 'Remove target', busy: true })).toBeDisabled();
    expect(screen.getByRole('button', { name: USE_2010 })).toBeDisabled();
    expect(screen.getByRole('button', { name: USE_2010 })).not.toBeBusy();
    await press('Remove target');
    await press(USE_2010);

    await storage.finish();
    await waitUntilGone('Remove target');
    // Long enough for a second save to begin, had there been one.
    await aMomentPasses();
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('button', { name: 'Daily target, Not set' })).toBeOnTheScreen();
    expect((await fixture.settings.load()).target).toBeNull();
  });

  it('has to wait while a target is being stored', async () => {
    const fixture = await openApp({ ...ADULT, profile: PROFILE, target: suggestTarget(PROFILE).target }, '/settings');
    await press(/^Daily target, 2.010 kcal$/);
    await choose('Active');

    const storage = storeSlowly(fixture);
    await press(/^Use 2.270 kcal a day$/);
    expect(await screen.findByRole('button', { name: /^Use 2.270 kcal a day$/, busy: true })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove target' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove target' })).not.toBeBusy();
    await press('Remove target');

    await storage.finish();
    await waitUntilGone('Remove target');
    await aMomentPasses();
    expect(storage.save).toHaveBeenCalledTimes(1);
    expect((await fixture.settings.load()).target).toMatchObject({ kcal: 2270 });
  });
});

// The answer comes up below the form, away from the field or the choice that led to it. Android
// reads it out by itself: it is a live region. An iPhone has none, so the app says it there, once
// the form has rested for a moment. The tests run as an iPhone.
describe('what a screen reader is told about the answer', () => {
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

  beforeEach(() => {
    announce.mockClear();
  });
  afterEach(() => notifyManager.setScheduler(defaultScheduler));

  /** Nobody changes an answer for this long, on the clock of the app. */
  const pause = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });

  it('the suggestion when it appears, and again when it changes', async () => {
    await openApp(ADULT, '/target');
    await fillIn();
    expect(screen.getByText(/^About 2.010 kcal a day$/)).toHaveProp('accessibilityLiveRegion', 'polite');
    // Not at once: the phone is still saying what was chosen.
    await pause(600);
    expect(announce).not.toHaveBeenCalled();
    await pause(200);
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^About 2.010\skcal a day$/)]]);

    await choose('Active');
    expect(screen.getByText(/^About 2.270 kcal a day$/)).toBeOnTheScreen();
    await pause(1000);
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith(expect.stringMatching(/^About 2.270\skcal a day$/));

    // Each answer is said once: more time changes nothing.
    await pause(5000);
    expect(announce).toHaveBeenCalledTimes(2);
  });

  it('the request to check the details', async () => {
    await openApp(ADULT, '/target');
    await fillIn();
    await pause(1000);
    announce.mockClear();

    await type('Age', '12');
    expect(screen.getByText(CHECK_DETAILS)).toHaveProp('accessibilityLiveRegion', 'polite');
    await pause(1000);
    expect(announce.mock.calls).toEqual([[CHECK_DETAILS]]);

    // And the suggestion again once the details are right, though it is the one from before.
    await type('Age', '34');
    await pause(1000);
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith(expect.stringMatching(/^About 2.010\skcal a day$/));
  });

  it('the number once, although the button names it too', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    const button = await screen.findByRole('button', { name: USE_2010 });
    // On Android a live region is read out whenever its words change. The button is not one, nor is it inside one.
    for (let node: TestInstance | null = button; node; node = node.parent) expect(node.props.accessibilityLiveRegion ?? 'none').toBe('none');

    await choose('Active');
    expect(screen.getByRole('button', { name: /^Use 2.270 kcal a day$/ })).toBeOnTheScreen();
    await pause(1000);
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^About 2.270\skcal a day$/)]]);
  });

  it('what to enter instead of a number that is too low, once', async () => {
    await openApp(ADULT, '/target');
    await choose('I have a number');
    await type('Calories a day (kcal)', '1000');
    await type('Calories a day (kcal)', '1001');
    await fireEvent(screen.getByLabelText('Calories a day (kcal)'), 'blur');
    await pause(1000);
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^Enter 1.500\skcal or more\./)]]);
  });

  it('which number is meant, and nothing more on top of that', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    await type('Weight (kg)', '70.125');
    expect(announce.mock.calls).toEqual([['Enter 70125 or 70.13']]);
    // The request to check the details would come in the middle of it, and say less.
    await pause(1000);
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('nothing about a number that was fine until the target was removed', async () => {
    await openApp({ ...ADULT, target: manualTarget(1200, 'female') }, '/');
    await openTab('Settings');
    await press(/^Daily target, 1.200 kcal$/);
    expect(await screen.findByLabelText('Calories a day (kcal)')).toHaveDisplayValue('1200');

    // On a phone the screen hears that the target is gone just before it leaves. On the clock of the tests it would have left by then.
    notifyManager.setScheduler((callback) => callback());
    await press('Remove target');
    expect(await screen.findByRole('button', { name: 'Daily target, Not set' })).toBeOnTheScreen();
    await pause(1000);
    expect(announce).not.toHaveBeenCalled();
  });

  it('the suggestion again when it is back after it was gone', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    expect(await screen.findByText(/^About 2.010 kcal a day$/)).toBeOnTheScreen();
    // Without an age there is no answer, and nothing to say about that.
    await type('Age', '');
    expect(screen.queryByText('Suggested target')).toBeNull();
    await pause(1000);
    expect(announce).not.toHaveBeenCalled();

    await type('Age', '34');
    await pause(1000);
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^About 2.010\skcal a day$/)]]);
  });

  it('nothing while a number is still being typed, also when a key leaves the answer as it is', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    // 1 cm and 18 cm lead to the same request to check the details.
    for (const height of ['1', '18']) {
      await type('Height (cm)', height);
      expect(screen.getByText(CHECK_DETAILS)).toBeOnTheScreen();
      await pause(500);
    }
    expect(announce).not.toHaveBeenCalled();

    await type('Height (cm)', '180');
    await pause(1000);
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^About 2.050\skcal a day$/)]]);
  });

  it('nothing about what the form opens with, nor about an answer that only passes by', async () => {
    await openApp({ ...ADULT, profile: PROFILE }, '/target');
    expect(await screen.findByText(/^About 2.010 kcal a day$/)).toBeOnTheScreen();
    await pause(1000);
    expect(announce).not.toHaveBeenCalled();

    // While another age is typed, the form holds one for a moment that the formula cannot use.
    await type('Age', '4');
    expect(screen.getByText(CHECK_DETAILS)).toBeOnTheScreen();
    await pause(500);
    await type('Age', '44');
    await pause(1000);
    expect(announce.mock.calls).toEqual([[expect.stringMatching(/^About 1.940\skcal a day$/)]]);

    // Typing the same age again ends where it began, so there is nothing new to say.
    await type('Age', '4');
    await pause(500);
    await type('Age', '44');
    await pause(1000);
    expect(announce).toHaveBeenCalledTimes(1);
  });
});
