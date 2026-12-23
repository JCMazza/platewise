import type { BodyProfile } from '@platewise/core';
import { parseAmount } from '@/ui/format';

export type Units = 'metric' | 'imperial';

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
}

const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

/** Values are left undefined when missing; the profile schema decides what is acceptable. */
export function bodyFromForm(form: BodyForm): Partial<BodyProfile> {
  const height = parseAmount(form.height);
  const weight = parseAmount(form.weight);
  const isMetric = form.units === 'metric';
  const inches = form.inches.trim() ? parseAmount(form.inches) : 0;
  return {
    age: parseAmount(form.age),
    heightCm: isMetric ? height : height !== undefined && inches !== undefined ? (height * 12 + inches) * CM_PER_INCH : undefined,
    weightKg: isMetric || weight === undefined ? weight : weight * KG_PER_LB,
    sex: form.sex,
    activity: form.activity,
    goal: form.goal,
  };
}

export function formFromProfile(profile: BodyProfile | null): BodyForm {
  if (!profile) return { units: 'metric', age: '', height: '', inches: '', weight: '' };
  const { age, heightCm, weightKg, sex, activity, goal } = profile;
  return {
    units: 'metric',
    age: String(age),
    height: String(Math.round(heightCm)),
    inches: '',
    weight: String(Math.round(weightKg * 10) / 10),
    sex,
    activity,
    goal,
  };
}
