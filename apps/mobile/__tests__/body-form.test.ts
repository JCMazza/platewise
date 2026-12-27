import type { BodyProfile } from '@platewise/core';
import { bodyFromForm, formFromProfile, withUnits, type BodyForm, type Units } from '@/features/target/body-form';

// Height and weight in the form of the daily target: how they are written in kilograms and
// centimetres or in pounds, feet and inches, and what a switch between the two makes of them.
// What the screen does with the form is in daily-target.test.tsx.

const EMPTY: BodyForm = { units: 'metric', age: '', height: '', inches: '', weight: '' };
const metric = (height: string, weight: string): BodyForm => ({ ...EMPTY, height, weight });
const imperial = (height: string, inches: string, weight: string): BodyForm => ({ ...EMPTY, units: 'imperial', height, inches, weight });

/** What the three fields read, which is all that a switch of the units may change. */
const fields = ({ units, height, inches, weight }: BodyForm) => ({ units, height, inches, weight });
const other = (units: Units): Units => (units === 'metric' ? 'imperial' : 'metric');
const thereAndBack = (form: BodyForm) => withUnits(withUnits(form, other(form.units)), form.units);

describe('a height in feet', () => {
  // Read as decimal numbers these would be 5 ft 1 in.
  it.each(['5.11', '5,11'])('is asked for again when 5 ft 11 in is typed as “%s”', (height) => {
    expect(bodyFromForm(imperial(height, '', '154'))).toMatchObject({ heightCm: undefined });
    expect(bodyFromForm(imperial('5', '11', '154')).heightCm).toBeCloseTo(180.34);
  });
});

describe('a number that can be read in two ways', () => {
  it('is no height and no weight until it is clear', () => {
    expect(bodyFromForm(metric('175', '70.125'))).toMatchObject({ heightCm: 175, weightKg: undefined });
    expect(bodyFromForm(metric('1.755', '70'))).toMatchObject({ heightCm: undefined, weightKg: 70 });
    expect(bodyFromForm(imperial('5', '8.875', '154.325'))).toMatchObject({ heightCm: undefined, weightKg: undefined });
    expect(bodyFromForm(metric('175', '70.13'))).toMatchObject({ heightCm: 175, weightKg: 70.13 });
  });
});

describe('switching the units', () => {
  it('writes kilograms and centimetres as pounds, feet and inches', () => {
    expect(fields(withUnits(metric('175', '70'), 'imperial'))).toEqual(fields(imperial('5', '8.9', '154.3')));
  });

  it('writes pounds, feet and inches as kilograms and centimetres', () => {
    expect(fields(withUnits(imperial('5', '9', '154'), 'metric'))).toEqual(fields(metric('175', '69.9')));
  });

  it('keeps the answers that have no unit', () => {
    const form: BodyForm = { ...metric('175', '70'), age: '34', sex: 'female', activity: 'light', goal: 'maintain' };
    expect(withUnits(form, 'imperial')).toMatchObject({ age: '34', sex: 'female', activity: 'light', goal: 'maintain' });
  });

  it('changes nothing when the units are the ones that are showing', () => {
    const form = metric('175', '70');
    expect(withUnits(form, 'metric')).toBe(form);
  });

  it.each<[string, BodyForm, BodyForm]>([
    ['nothing', metric('', ''), imperial('', '', '')],
    ['a weight only', metric('', '70'), imperial('', '', '154.3')],
    ['a height only', imperial('5', '9', ''), metric('175', '')],
    ['feet without inches', imperial('6', '', '200'), metric('183', '90.7')],
    ['inches without feet', imperial('', '9', '154'), metric('', '69.9')],
    ['a decimal comma', metric('175', '70,5'), imperial('5', '8.9', '155.4')],
    ['something that is not a number', metric('17o', '-70'), imperial('', '', '')],
    ['inches that are not a number', imperial('5', 'nine', '154'), metric('', '69.9')],
    ['a weight that can be read in two ways', metric('175', '70.125'), imperial('5', '8.9', '')],
  ])('carries over %s, and leaves empty what it cannot read', (_case, from, to) => {
    expect(fields(withUnits(from, to.units))).toEqual(fields(to));
  });

  it('rounds a height before it is split, so it never shows twelve inches', () => {
    // 182.8 cm is 71.97 in.
    expect(fields(withUnits(metric('182.8', '80'), 'imperial'))).toMatchObject({ height: '6', inches: '0' });
    expect(fields(withUnits(metric('152', '50'), 'imperial'))).toMatchObject({ height: '4', inches: '11.8' });
  });

  // Rounding alone cannot do this: 5 ft 9 in is 175 cm, and 175 cm is 5 ft 8.9 in.
  it.each<[string, BodyForm]>([
    ['a whole height and weight', metric('176', '70')],
    ['more decimals than the fields show', metric('175.5', '70.25')],
    ['a decimal comma and a zero at the end', metric('180', '70,50')],
    ['feet, inches and pounds', imperial('5', '9', '154')],
    ['feet without inches', imperial('6', '', '200')],
    ['half an inch and half a pound', imperial('5', '9.5', '154.5')],
    ['something that is not a number', metric('17o', 'abc')],
    ['numbers that can be read in two ways', metric('1.755', '70.125')],
    ['an empty form', EMPTY],
  ])('gives back exactly what was typed after a switch there and back: %s', (_case, form) => {
    expect(fields(thereAndBack(form))).toEqual(fields(form));
    // And again, however often the units are switched.
    expect(fields(thereAndBack(thereAndBack(form)))).toEqual(fields(form));
    expect(fields(withUnits(thereAndBack(form), other(form.units)))).toEqual(fields(withUnits(form, other(form.units))));
  });

  it('gives back what was typed for every whole height and weight in the range of the formula', () => {
    for (let cm = 120; cm <= 230; cm += 1) expect(fields(thereAndBack(metric(String(cm), '70')))).toEqual(fields(metric(String(cm), '70')));
    for (let lb = 66; lb <= 772; lb += 1) expect(fields(thereAndBack(imperial('5', '9', String(lb))))).toEqual(fields(imperial('5', '9', String(lb))));
  });

  it('converts again what was changed after the switch, and gives back the rest', () => {
    const switched = withUnits(metric('176', '70'), 'imperial');
    expect(fields(switched)).toEqual(fields(imperial('5', '9.3', '154.3')));

    expect(fields(withUnits({ ...switched, weight: '160' }, 'metric'))).toEqual(fields(metric('176', '72.6')));
    expect(fields(withUnits({ ...switched, inches: '10' }, 'metric'))).toEqual(fields(metric('178', '70')));
    expect(fields(withUnits({ ...switched, height: '6' }, 'metric'))).toEqual(fields(metric('207', '70')));
  });

  // The fields round: 120 cm reads 3 ft 11.2 in, which would be 119.9 cm and too small for the formula.
  it.each<[string, BodyForm]>([
    ['centimetres and kilograms', metric('120', '70')],
    ['feet, inches and pounds', imperial('5', '9', '154')],
  ])('stands for exactly the same body in both units: %s', (_case, form) => {
    const body = bodyFromForm(form);
    expect(bodyFromForm(withUnits(form, other(form.units)))).toEqual(body);
    expect(bodyFromForm(thereAndBack(form))).toEqual(body);
  });

  it('counts a field as it reads once it was changed, and the others still exactly', () => {
    const switched = withUnits(metric('176', '70'), 'imperial');
    expect(bodyFromForm({ ...switched, weight: '160' })).toMatchObject({ heightCm: 176, weightKg: 160 * 0.45359237 });
    expect(bodyFromForm({ ...switched, inches: '10' })).toMatchObject({ heightCm: 70 * 2.54, weightKg: 70 });
  });
});

describe('the form of a stored body', () => {
  const stored = (heightCm: number, weightKg: number): BodyProfile => ({ age: 34, sex: 'female', heightCm, weightKg, activity: 'light', goal: 'maintain' });

  it('is empty, in kilograms and centimetres, while nothing is stored', () => {
    expect(formFromProfile(null)).toEqual(EMPTY);
  });

  it('opens in kilograms and centimetres, with the other answers as they were given', () => {
    expect(formFromProfile(stored(175, 70))).toMatchObject({ ...metric('175', '70'), age: '34', sex: 'female', activity: 'light', goal: 'maintain' });
    expect(fields(formFromProfile(stored(175.26, 69.853)))).toEqual(fields(metric('175', '69.9')));
  });

  it('shows pounds, feet and inches from the stored numbers, not from the rounded fields', () => {
    // 5 ft 9 in and 154 lb, as the form stores them. From the fields, 175 cm and 69.9 kg, it would be 5 ft 8.9 in and 154.1 lb.
    const given = bodyFromForm(imperial('5', '9', '154'));
    const form = formFromProfile(stored(given.heightCm ?? 0, given.weightKg ?? 0));
    expect(fields(withUnits(form, 'imperial'))).toEqual(fields(imperial('5', '9', '154')));
    expect(fields(thereAndBack(form))).toEqual(fields(metric('175', '69.9')));
  });

  it('stands for the stored body itself, in either units, until a field is changed', () => {
    const body = stored(152.4, 50.349);
    const form = formFromProfile(body);
    expect(fields(form)).toEqual(fields(metric('152', '50.3')));
    expect(bodyFromForm(form)).toEqual(body);
    expect(bodyFromForm(withUnits(form, 'imperial'))).toEqual(body);
    expect(bodyFromForm({ ...form, height: '153' })).toEqual({ ...body, heightCm: 153 });
  });

  it('converts the fields again once they were changed', () => {
    const form = formFromProfile(stored(175.26, 69.853));
    expect(fields(withUnits({ ...form, weight: '72' }, 'imperial'))).toEqual(fields(imperial('5', '9', '158.7')));
  });
});
