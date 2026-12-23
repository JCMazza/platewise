import { describe, expect, it } from 'vitest';
import { kcalFromMacros } from '../nutrition/nutrients';
import { bodyProfileSchema, manualTarget, suggestTarget, type BodyProfile } from './targets';

const profile: BodyProfile = { age: 35, sex: 'male', heightCm: 180, weightKg: 80, activity: 'light', goal: 'maintain' };

describe('suggestTarget', () => {
  it('follows Mifflin-St Jeor for maintenance', () => {
    // (10*80 + 6.25*180 - 5*35 + 5) * 1.375 = 2413
    expect(suggestTarget(profile).target.kcal).toBe(2410);
  });

  it('plans a moderate deficit for weight loss', () => {
    const { target, maintenanceKcal } = suggestTarget({ ...profile, goal: 'lose' });
    expect(maintenanceKcal - target.kcal).toBe(440);
  });

  it.each([['female', 1200], ['male', 1500], ['unspecified', 1500]] as const)('never goes below the minimum (%s)', (sex, floor) => {
    const small: BodyProfile = { age: 70, sex, heightCm: 150, weightKg: 45, activity: 'low', goal: 'lose' };
    const { target, notes } = suggestTarget(small);
    expect(target.kcal).toBe(floor);
    expect(notes).toContain('raised-to-minimum');
  });

  it('does not plan weight loss for someone who is underweight', () => {
    const slim: BodyProfile = { ...profile, weightKg: 55, goal: 'lose' };
    const { target, maintenanceKcal, notes } = suggestTarget(slim);
    expect(notes).toEqual(['loss-not-advised']);
    expect(target.kcal).toBe(maintenanceKcal);
  });

  it('splits macros that add up and stay positive across body sizes', () => {
    for (const weightKg of [40, 80, 160, 300]) {
      for (const goal of ['lose', 'maintain', 'gain'] as const) {
        const { target } = suggestTarget({ ...profile, weightKg, goal });
        expect(Math.abs(kcalFromMacros(target) - target.kcal)).toBeLessThan(10);
        expect(target.carbs).toBeGreaterThan(0);
      }
    }
  });

  it('only accepts adults', () => {
    expect(bodyProfileSchema.safeParse({ ...profile, age: 17 }).success).toBe(false);
  });
});

describe('manualTarget', () => {
  it('rejects unsafe or nonsensical values', () => {
    expect(manualTarget(800, 'female')).toBeUndefined();
    expect(manualTarget(1300)).toBeUndefined();
    expect(manualTarget(Number.NaN)).toBeUndefined();
    expect(manualTarget(1300, 'female')?.kcal).toBe(1300);
  });
});
