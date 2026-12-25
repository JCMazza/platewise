import { describe, expect, it } from 'vitest';
import { absent, control } from './screen';
import { EMPTY_DIARY, SAVE_MS, SETTINGS, UP, dayTotal, journey, targetRow } from './support';

/** Somebody made up, and what the formula says about them. `packages/core` tests the formula itself. */
const BODY = { age: '30', kilograms: '70', centimetres: '175' } as const;
/** The same body in the other units. */
const IN_POUNDS = { pounds: '154.3', feet: '5', inches: '8.9' } as const;
const KCAL = 1540;
const SUGGESTION = 'About 1,540 kcal a day';
const USE_IT = 'Use 1,540 kcal a day';

describe('a daily target from the form', () => {
  const app = journey('daily-target');

  it('waits for every answer before it suggests a number', async () => {
    const { device, shot } = app;
    await device.tap('Set a target');
    await device.waitForAll([
      'Optional. The diary works just as well without a target.',
      control('Suggest one', { checked: true }),
      control('kg, cm', { checked: true }),
      // The button is there from the start and says what the form is for.
      control('Use this target', { enabled: false }),
    ]);

    await device.fill('Age', BODY.age);
    await device.fill('Weight (kg)', BODY.kilograms);
    await device.fill('Height (cm)', BODY.centimetres);
    await device.hideKeyboard();
    await shot('about-you');
    await device.scrollAndTap('Male');
    await device.scrollAndTap('Mostly sitting');
    // The goal is still missing.
    await device.waitForControl('Use this target', { enabled: false });

    await device.scrollAndTap('Lose slowly');
    await device.waitForControl(USE_IT, { enabled: true });
    await device.scrollTo(SUGGESTION);
    await device.waitForAll(['Protein 112 g, carbs 158 g, fat 51 g. Staying as you are takes about 1,980 kcal.']);
    await shot('suggestion');
  });

  it('keeps the same body when the units are changed, there and back', async () => {
    const { device, shot } = app;
    await device.scrollTo('lb, ft', { direction: 'up' });
    await device.tap('lb, ft');
    await device.waitForField('Weight (lb)');
    expect(await device.fieldText('Weight (lb)')).toBe(IN_POUNDS.pounds);
    expect(await device.fieldText('Height (ft)')).toBe(IN_POUNDS.feet);
    expect(await device.fieldText('Height, inches')).toBe(IN_POUNDS.inches);
    // So the suggestion stays as it was.
    await device.waitForControl(USE_IT, { enabled: true });
    await shot('in-pounds');

    await device.tap('kg, cm');
    await device.waitForField('Weight (kg)');
    expect(await device.fieldText('Weight (kg)')).toBe(BODY.kilograms);
    expect(await device.fieldText('Height (cm)')).toBe(BODY.centimetres);
  });

  it('shows the day against the number once it is taken', async () => {
    const { device, shot } = app;
    await device.tap(USE_IT);
    await device.waitForAll([dayTotal(0, 0, KCAL), EMPTY_DIARY, absent('Set a target')], { timeoutMs: SAVE_MS });
    await shot('day-against-the-suggestion');
  });

  it('opens on the same answers again from Settings, and leads back there when the target is removed', async () => {
    const { device } = app;
    await device.tap('Settings');
    await device.tap(targetRow(KCAL));
    await device.waitForAll([control('Suggest one', { checked: true }), control(USE_IT, { enabled: true })]);
    expect(await device.fieldText('Age')).toBe(BODY.age);
    expect(await device.fieldText('Weight (kg)')).toBe(BODY.kilograms);

    await device.scrollAndTap('Remove target');
    await device.waitForAll([targetRow(), control(SETTINGS.hideNumbers, { checked: false }), absent('Remove target')], { timeoutMs: SAVE_MS });
    await device.tap('Diary');
    await device.waitForAll([dayTotal(0, 0), 'Set a target']);
  });

  it('is only offered, and can be left without one', async () => {
    const { device } = app;
    await device.tap('Set a target');
    await device.waitForControl('Suggest one', { checked: true });
    await device.tap(UP);
    await device.waitForAll([dayTotal(0, 0), 'Set a target', EMPTY_DIARY]);
  });
});
