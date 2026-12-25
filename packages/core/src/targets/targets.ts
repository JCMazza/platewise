import { z } from 'zod';
import { nutrientsSchema } from '../nutrition/nutrients';

export const MINIMUM_AGE = 18;

/**
 * Bounds commonly cited for weight-loss diets followed without supervision. They are limits, not
 * recommendations. Without a stated sex the higher one applies.
 */
const KCAL_FLOOR = { female: 1200, male: 1500, unspecified: 1500 } as const;
const HEALTHY_BMI_MIN = 18.5;
/** Energy in 1 kg of body fat, the usual planning figure. */
const KCAL_PER_KG = 7700;
const WEEKLY_CHANGE_KG = { lose: -0.4, maintain: 0, gain: 0.25 } as const;

const ACTIVITY_FACTOR = { low: 1.2, light: 1.375, moderate: 1.55, high: 1.725 } as const;
/** Mifflin-St Jeor constants; the midpoint is used when sex is not given. */
const SEX_OFFSET = { female: -161, male: 5, unspecified: -78 } as const;
const PROTEIN_G_PER_KG = { lose: 1.6, maintain: 1.2, gain: 1.6 } as const;
/** Above this BMI, protein per kg of actual weight would be far too high. */
const PROTEIN_BMI_CAP = 27;
const FAT_SHARE = 0.3;
const FIBER_G_PER_1000_KCAL = 14;

export const bodyProfileSchema = z.object({
  age: z.number().int().min(MINIMUM_AGE).max(110),
  sex: z.enum(['female', 'male', 'unspecified']),
  heightCm: z.number().min(120).max(230),
  weightKg: z.number().min(30).max(350),
  activity: z.enum(['low', 'light', 'moderate', 'high']),
  goal: z.enum(['lose', 'maintain', 'gain']),
});
export type BodyProfile = z.infer<typeof bodyProfileSchema>;

export const targetSchema = nutrientsSchema.extend({ origin: z.enum(['calculated', 'manual']) });
export type Target = z.infer<typeof targetSchema>;

export type TargetNote = 'raised-to-minimum' | 'loss-not-advised';

export interface TargetSuggestion {
  target: Target;
  maintenanceKcal: number;
  /** Why the result differs from what was asked for, so the app can say so. */
  notes: TargetNote[];
}

export function bodyMassIndex({ heightCm, weightKg }: Pick<BodyProfile, 'heightCm' | 'weightKg'>): number {
  return weightKg / (heightCm / 100) ** 2;
}

/** The lowest target the app takes. The one that is set already, `current`, is never too low. */
export function minimumKcal(sex?: BodyProfile['sex'], current?: Target | null): number {
  const kcal = current?.kcal ?? Infinity;
  // A typed target is stored without the sex it was allowed for. While none is known, one below the higher bound tells that the lower one applied.
  const bound = KCAL_FLOOR[sex ?? (kcal < KCAL_FLOOR.unspecified ? 'female' : 'unspecified')];
  return Math.min(bound, kcal);
}

export function suggestTarget(profile: BodyProfile): TargetSuggestion {
  const { age, sex, heightCm, weightKg, activity } = profile;
  const notes: TargetNote[] = [];

  let goal = profile.goal;
  if (goal === 'lose' && bodyMassIndex(profile) < HEALTHY_BMI_MIN) {
    goal = 'maintain';
    notes.push('loss-not-advised');
  }

  const restingKcal = 10 * weightKg + 6.25 * heightCm - 5 * age + SEX_OFFSET[sex];
  const maintenanceKcal = restingKcal * ACTIVITY_FACTOR[activity];
  let kcal = maintenanceKcal + (WEEKLY_CHANGE_KG[goal] * KCAL_PER_KG) / 7;
  if (kcal < minimumKcal(sex)) {
    kcal = minimumKcal(sex);
    notes.push('raised-to-minimum');
  }

  const proteinWeight = Math.min(weightKg, PROTEIN_BMI_CAP * (heightCm / 100) ** 2);
  return {
    target: { ...splitMacros(roundTo(kcal, 10), proteinWeight * PROTEIN_G_PER_KG[goal]), origin: 'calculated' },
    maintenanceKcal: roundTo(maintenanceKcal, 10),
    notes,
  };
}

/** The highest target the app takes. A number above it is a slip of the finger. */
export const MAXIMUM_KCAL = 10_000;

/** A target the user typed in. Returns `undefined` for one that is too low or too high instead of adjusting it silently. */
export function manualTarget(kcal: number, sex?: BodyProfile['sex'], current?: Target | null): Target | undefined {
  if (!Number.isFinite(kcal) || kcal < minimumKcal(sex, current) || kcal > MAXIMUM_KCAL) return undefined;
  return { ...splitMacros(Math.round(kcal), (kcal * 0.2) / 4), origin: 'manual' };
}

function splitMacros(kcal: number, proteinGrams: number) {
  // Leave room for fat and carbohydrate even when a small target meets a high protein need.
  const protein = Math.round(Math.min(proteinGrams, (kcal * 0.35) / 4));
  const fat = Math.round((kcal * FAT_SHARE) / 9);
  const carbs = Math.round((kcal - protein * 4 - fat * 9) / 4);
  return { kcal, protein, fat, carbs, fiber: Math.round((kcal / 1000) * FIBER_G_PER_1000_KCAL) };
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}
