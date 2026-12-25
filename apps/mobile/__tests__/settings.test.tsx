import { toDay } from '@platewise/core';
import { fireEvent, screen } from '@testing-library/react-native';
import { DEFAULT_SETTINGS } from '@/data/settings-repository';
import { meal } from './support/fakes';
import { ADULT, aMomentPasses, CONSENTED, goBack, hold, openApp, openTab, press, type } from './support/open-app';

// The settings: taking the diary out of the app, deleting everything, and switching AI analysis
// on and off. “Hide numbers” and the daily target have files of their own.

const TODAY = toDay(new Date());
const TARGET = { kcal: 2000, protein: 100, carbs: 250, fat: 67, fiber: 28, origin: 'manual' } as const;
const DIARY = [meal('x', { day: TODAY })];

const EXPORT = 'Export diary, A CSV file for any spreadsheet';
const DELETE_ALL = 'Delete all my data, Diary, photos, target and settings';

describe('exporting the diary', () => {
  it('hands the diary to the export, once for each tap', async () => {
    const { exportDiary } = await openApp(ADULT, '/settings', DIARY);
    await press(EXPORT);
    // A finished export shows nothing in the app: the phone's share sheet takes over from here.
    await aMomentPasses();
    expect(exportDiary).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: EXPORT })).not.toBeBusy();
    expect(screen.queryByText('Export failed')).toBeNull();
  });

  it('says so when the export fails, and works again after that', async () => {
    const { exportDiary } = await openApp(ADULT, '/settings', DIARY);
    exportDiary.mockRejectedValueOnce(new Error('no room on this phone'));
    await press(EXPORT);
    expect(await screen.findByText('Export failed')).toBeOnTheScreen();
    expect(screen.getByText('The diary could not be exported. Please try again.')).toBeOnTheScreen();

    await press('OK');
    expect(screen.queryByText('Export failed')).toBeNull();

    await press(EXPORT);
    await aMomentPasses();
    expect(exportDiary).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Export failed')).toBeNull();
  });
});

describe('deleting all data', () => {
  it('asks first, and “Cancel” keeps everything', async () => {
    const { meals, settings, media } = await openApp({ ...CONSENTED, target: TARGET }, '/settings', DIARY);
    await press(DELETE_ALL);
    expect(await screen.findByText('Delete everything?')).toBeOnTheScreen();
    expect(screen.getByText('Your diary, photos, target and settings will be removed from this phone. This cannot be undone.')).toBeOnTheScreen();

    await press('Cancel');
    expect(screen.queryByText('Delete everything?')).toBeNull();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeSelected();
    expect(await meals.all()).toHaveLength(1);
    expect(await settings.load()).toMatchObject({ ageGate: 'adult', target: { kcal: 2000 } });
    expect(media.deleteEverything).not.toHaveBeenCalled();
  });

  it('removes the diary, the photos and the settings, and starts over at the welcome screen', async () => {
    const { meals, settings, media } = await openApp({ ...CONSENTED, target: TARGET }, '/settings', DIARY);
    await press(DELETE_ALL);
    await press('Delete everything');
    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Diary' })).toBeNull();
    expect(await meals.all()).toEqual([]);
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);
    expect(media.deleteEverything).toHaveBeenCalledTimes(1);

    // Whoever goes on from here finds an empty diary, without the target and with AI switched off.
    await type('How old are you?', '40');
    await press('Continue');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.getByLabelText('0 kcal, 0 meals')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Set a target' })).toBeOnTheScreen();
    expect(screen.queryByText('Log again')).toBeNull();
    expect((await settings.load()).aiConsent).toBeNull();
  });

  it('says so when not everything could be deleted', async () => {
    const { meals, settings } = await openApp(ADULT, '/settings', DIARY);
    jest.spyOn(meals, 'deleteAll').mockRejectedValueOnce(new Error('database is locked'));
    await press(DELETE_ALL);
    await press('Delete everything');
    expect(await screen.findByText('Not everything was deleted')).toBeOnTheScreen();
    expect(screen.getByText('Please try again.')).toBeOnTheScreen();

    await press('OK');
    expect(screen.queryByText('Not everything was deleted')).toBeNull();
    expect(screen.getByRole('button', { name: 'Settings' })).toBeSelected();
    expect(await meals.all()).toHaveLength(1);
    expect(await settings.load()).toMatchObject({ ageGate: 'adult' });
  });
});

// The dialog is gone at once, and the work behind it takes seconds in a long diary. Until it is done the page stays as it is.
describe('while everything is being deleted', () => {
  /** Says yes, and stops the work where the diary and the settings are gone and the file of the database is still being written anew. */
  async function deleteSlowly(settings = CONSENTED) {
    const fixture = await openApp({ ...settings, target: TARGET }, '/settings', DIARY);
    const cleaning = hold(fixture, 'VACUUM');
    await press(DELETE_ALL);
    await press('Delete everything');
    expect(await screen.findByRole('button', { name: DELETE_ALL, busy: true })).toBeDisabled();
    return { ...fixture, cleaning };
  }

  it('its row shows the work until the app starts over, and takes no second tap', async () => {
    const { media, cleaning } = await deleteSlowly();
    await press(DELETE_ALL);
    expect(screen.queryByText('Delete everything?')).toBeNull();

    await cleaning.letThrough();
    await type('How old are you?', '40');
    expect(media.deleteEverything).toHaveBeenCalledTimes(1);
    await press('Continue');
    await openTab('Settings');
    expect(await screen.findByRole('button', { name: DELETE_ALL, busy: false })).toBeEnabled();
  });

  it.each([
    ['on', CONSENTED],
    ['off', ADULT],
  ])('no other row reads or stores what is being deleted (AI analysis is %s)', async (_, before) => {
    const { settings, exportDiary, cleaning } = await deleteSlowly(before);
    const save = jest.spyOn(settings, 'save');
    for (const name of [EXPORT, /^Daily target/]) expect(screen.getByRole('button', { name })).toBeDisabled();
    for (const name of ['Hide numbers', 'AI analysis']) expect(screen.getByRole('switch', { name })).toBeDisabled();
    await press(EXPORT);
    await fireEvent.press(screen.getByRole('switch', { name: 'Hide numbers' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'AI analysis' }));
    await press(/^Daily target/);
    await aMomentPasses();
    expect(screen).toHavePathname('/settings');
    expect(exportDiary).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();

    await cleaning.letThrough();
    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);
  });

  it('a setting that was still being stored does not bring the others back', async () => {
    const fixture = await openApp({ ...CONSENTED, target: TARGET }, '/settings', DIARY);
    const storing = hold(fixture, 'INSERT');
    await fireEvent.press(screen.getByRole('switch', { name: 'Hide numbers' }));
    await press(DELETE_ALL);
    await press('Delete everything');
    await aMomentPasses();
    await storing.letThrough();

    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
    await aMomentPasses();
    expect(await fixture.settings.load()).toEqual(DEFAULT_SETTINGS);
    expect(await fixture.meals.all()).toEqual([]);
  });

  it('ends with a failure as well, and then every row works again', async () => {
    const { exportDiary, cleaning } = await deleteSlowly();
    await cleaning.letFail();
    expect(await screen.findByText('Not everything was deleted')).toBeOnTheScreen();
    await press('OK');
    expect(await screen.findByRole('button', { name: DELETE_ALL, busy: false })).toBeEnabled();

    await press(EXPORT);
    await aMomentPasses();
    expect(exportDiary).toHaveBeenCalledTimes(1);
    await press(/^Daily target/);
    expect(await screen.findByRole('button', { name: 'Remove target' })).toBeOnTheScreen();
  });
});

describe('deleting all data when the phone cannot clean up after it', () => {
  const FAILED = 'Not everything was deleted';

  /** The diary and the settings are deleted, but the first `times` attempts to take them out of the files fail. */
  async function deleteOnAFullPhone(times: number) {
    // From the diary, as everybody comes: it has been on the screen, and is still there behind the settings.
    const fixture = await openApp({ ...CONSENTED, target: TARGET }, '/', DIARY);
    expect(await screen.findByRole('button', { name: /^Meal x/ })).toBeOnTheScreen();
    await openTab('Settings');
    const { run } = fixture.database;
    let failures = 0;
    jest.spyOn(fixture.database, 'run').mockImplementation(async (sql, params) => {
      if (sql === 'VACUUM' && (failures += 1) <= times) throw new Error('database or disk is full');
      await run(sql, params);
    });
    await press(DELETE_ALL);
    await press('Delete everything');
    expect(await screen.findByText(FAILED)).toBeOnTheScreen();
    await press('OK');
    return fixture;
  }

  it('has deleted the diary, the settings and the pictures all the same', async () => {
    const { meals, settings, media } = await deleteOnAFullPhone(1);
    expect(await meals.all()).toEqual([]);
    expect(await settings.load()).toEqual(DEFAULT_SETTINGS);
    expect(media.deleteEverything).toHaveBeenCalledTimes(1);
    // And it does not go on showing a diary that is gone.
    await openTab('Diary');
    expect(await screen.findByText('Nothing logged yet')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: /^Meal x/ })).toBeNull();
  });

  it('can be tried again from the same place, and then starts over', async () => {
    await deleteOnAFullPhone(2);
    expect(screen.getByRole('button', { name: 'Settings' })).toBeSelected();
    await press(DELETE_ALL);
    await press('Delete everything');
    expect(await screen.findByText(FAILED)).toBeOnTheScreen();
    await press('OK');

    await press(DELETE_ALL);
    await press('Delete everything');
    expect(await screen.findByLabelText('How old are you?')).toBeOnTheScreen();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

describe('the switch for AI analysis', () => {
  it('switched off, makes the next use of AI ask again', async () => {
    const { settings } = await openApp(CONSENTED, '/settings');
    expect(await screen.findByRole('switch', { name: 'AI analysis' })).toBeChecked();

    await fireEvent.press(screen.getByRole('switch', { name: 'AI analysis' }));
    expect(await screen.findByRole('switch', { name: 'AI analysis', checked: false })).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toBeNull();

    await press('Log food');
    expect(await screen.findByText('AI is off until you allow it. You are asked first.')).toBeOnTheScreen();
    await press(/^Describe it/);
    expect(await screen.findByText('Let AI look at your food?')).toBeOnTheScreen();
    expect(screen.queryByLabelText('What did you have?')).toBeNull();
  });

  it('switched on, asks first and comes back to the settings', async () => {
    const { settings } = await openApp(ADULT, '/settings');
    expect(await screen.findByRole('switch', { name: 'AI analysis' })).not.toBeChecked();

    await fireEvent.press(screen.getByRole('switch', { name: 'AI analysis' }));
    expect(await screen.findByText('Let AI look at your food?')).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toBeNull();

    await press('Allow AI analysis');
    expect(await screen.findByRole('switch', { name: 'AI analysis', checked: true })).toBeOnTheScreen();
    expect((await settings.load()).aiConsent).toMatchObject({ version: 1 });
  });

  it('stays off when the question is left without an answer', async () => {
    const { settings } = await openApp(ADULT, '/settings');
    await fireEvent.press(await screen.findByRole('switch', { name: 'AI analysis' }));
    expect(await screen.findByText('Let AI look at your food?')).toBeOnTheScreen();

    await goBack();
    expect(await screen.findByRole('switch', { name: 'AI analysis' })).not.toBeChecked();
    expect((await settings.load()).aiConsent).toBeNull();
  });
});

describe('a setting that the phone cannot store', () => {
  it('goes back to what it was, and the app says why', async () => {
    const { settings } = await openApp(ADULT, '/settings');
    jest.spyOn(settings, 'save').mockRejectedValueOnce(new Error('database or disk is full'));
    await fireEvent.press(await screen.findByRole('switch', { name: 'Hide numbers' }));
    expect(await screen.findByText('That could not be saved')).toBeOnTheScreen();
    expect(screen.getByText('Please try again.')).toBeOnTheScreen();

    await press('OK');
    expect(screen.getByRole('switch', { name: 'Hide numbers' })).not.toBeChecked();
    expect(await settings.load()).toMatchObject({ hideNumbers: false });

    await fireEvent.press(screen.getByRole('switch', { name: 'Hide numbers' }));
    expect(await screen.findByRole('switch', { name: 'Hide numbers', checked: true })).toBeOnTheScreen();
    expect(screen.queryByText('That could not be saved')).toBeNull();
    expect(await settings.load()).toMatchObject({ hideNumbers: true });
  });
});
