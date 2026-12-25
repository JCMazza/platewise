import type { BodyProfile } from '@platewise/core';
import { parseAmount } from '@/ui/format';

export type Units = 'metric' | 'imperial';

/** The fields whose numbers depend on the units. */
type Measures = Pick<BodyForm, 'height' | 'inches' | 'weight'>;

/** What these fields stand for. */
type Size = Pick<Partial<BodyProfile>, 'heightCm' | 'weightKg'>;

/** The form as typed. `height` is in cm or feet and `weight` in kg or lb, depending on `units`. */
export interface BodyForm {
  units: Units;
  age: string;
  height: string;
  inches: string;
  weight: string;
  sex?: BodyProfile['sex'];
  activity?: BodyProfile['activity'];
  goal?: BodyProfile['goal'];
  /**
   * What is known beyond the fields, for as long as they still read `here`: the height and the weight
   * themselves (`size`), and how they are written in the other units (`there`). The fields show
   * rounded numbers. Going on from those would change a body that nobody touched, a little with every
   * visit and every switch.
   */
  known?: { here: Measures; there: Measures; size: Size };
}

const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

/** What is known about each of the two, unless its field was changed. A new weight says nothing about the height. */
function untouched({ known, height, inches, weight }: BodyForm) {
  return {
    height: known?.here.height === height && known.here.inches === inches ? known : undefined,
    weight: known?.here.weight === weight ? known : undefined,
  };
}

/** Values are left undefined when missing; the profile schema decides what is acceptable. */
export function bodyFromForm(form: BodyForm): Partial<BodyProfile> {
  const height = parseAmount(form.height);
  const weight = parseAmount(form.weight);
  const isMetric = form.units === 'metric';
  // Many people write 5 ft 11 in as “5.11”, which as a decimal number would be 5 ft 1 in. So feet only count when they are whole.
  const feet = height !== undefined && Number.isInteger(height) ? height : undefined;
  const inches = form.inches.trim() ? parseAmount(form.inches) : 0;
  const typed: Size = {
    heightCm: isMetric ? height : feet !== undefined && inches !== undefined ? (feet * 12 + inches) * CM_PER_INCH : undefined,
    weightKg: isMetric || weight === undefined ? weight : weight * KG_PER_LB,
  };
  const known = untouched(form);
  return {
    age: parseAmount(form.age),
    heightCm: (known.height?.size ?? typed).heightCm,
    weightKg: (known.weight?.size ?? typed).weightKg,
    sex: form.sex,
    activity: form.activity,
    goal: form.goal,
  };
}

const oneDecimal = (value: number) => String(Math.round(value * 10) / 10);

/**
 * A height and a weight as the fields show them: whole centimetres, and one decimal for kilograms,
 * pounds and inches. Whole inches would be the usual way to say a height, but would move one that
 * was typed in centimetres by up to 1.3 cm. A value that is missing leaves its field empty.
 */
function written({ heightCm, weightKg }: Size, units: Units): Measures {
  if (units === 'metric') {
    return {
      height: heightCm === undefined ? '' : String(Math.round(heightCm)),
      inches: '',
      weight: weightKg === undefined ? '' : oneDecimal(weightKg),
    };
  }
  // Rounded before it is split into feet and inches, so that 182.8 cm reads 6 ft 0 in and not 5 ft 12 in.
  const tenthsOfAnInch = heightCm === undefined ? undefined : Math.round((heightCm / CM_PER_INCH) * 10);
  return {
    height: tenthsOfAnInch === undefined ? '' : String(Math.floor(tenthsOfAnInch / 120)),
    inches: tenthsOfAnInch === undefined ? '' : String((tenthsOfAnInch % 120) / 10),
    weight: weightKg === undefined ? '' : oneDecimal(weightKg / KG_PER_LB),
  };
}

/**
 * The same form in the other units. A height or weight that is empty or not a number comes out
 * empty, and one that was not touched since the last switch goes back to what it was before it.
 */
export function withUnits(form: BodyForm, units: Units): BodyForm {
  if (units === form.units) return form;
  const here: Measures = { height: form.height, inches: form.inches, weight: form.weight };
  const { heightCm, weightKg } = bodyFromForm(form);
  const size: Size = { heightCm, weightKg };
  const converted = written(size, units);
  const known = untouched(form);
  const { height, inches } = known.height?.there ?? converted;
  const { weight } = known.weight?.there ?? converted;
  const there: Measures = { height, inches, weight };
  return { ...form, units, ...there, known: { here: there, there: here, size } };
}

export function formFromProfile(profile: BodyProfile | null): BodyForm {
  if (!profile) return { units: 'metric', age: '', height: '', inches: '', weight: '' };
  const { age, sex, activity, goal, heightCm, weightKg } = profile;
  const size: Size = { heightCm, weightKg };
  const here = written(size, 'metric');
  // Someone who gave pounds and feet finds exactly those again, not the rounded kilograms turned back.
  return { units: 'metric', age: String(age), ...here, sex, activity, goal, known: { here, there: written(size, 'imperial'), size } };
}
