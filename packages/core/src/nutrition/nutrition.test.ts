import { describe, expect, it } from 'vitest';
import { exactly, isExact, sumEstimates, toEstimate } from './estimate';
import { kcalFromMacros, nutrientsFor, per100gFrom, sumNutrients } from './nutrients';

const rice = { kcal: 129, protein: 2.7, carbs: 28, fat: 0.3, fiber: 0.4 };

describe('nutrients', () => {
  it('scales a per-100 g composition to a portion and back', () => {
    const portion = nutrientsFor(rice, 250);
    expect(portion.kcal).toBeCloseTo(322.5);
    expect(per100gFrom(portion, 250).carbs).toBeCloseTo(28);
  });

  it('refuses to derive a composition from a weightless portion', () => {
    expect(() => per100gFrom(rice, 0)).toThrow(RangeError);
  });

  it('sums to zero for an empty list', () => {
    expect(sumNutrients([]).kcal).toBe(0);
  });

  it('uses Atwater factors', () => {
    expect(kcalFromMacros({ protein: 10, carbs: 10, fat: 10 })).toBe(170);
  });
});

describe('estimates', () => {
  it('repairs bounds a model returned out of order, negative or not finite', () => {
    expect(toEstimate(200, 150, 100)).toEqual({ low: 100, likely: 150, high: 200 });
    expect(toEstimate(-5, 10, Number.NaN)).toEqual({ low: 0, likely: 0, high: 10 });
  });

  it('combines independent spreads in quadrature', () => {
    const sum = sumEstimates([toEstimate(70, 100, 130), toEstimate(60, 100, 140)]);
    expect(sum).toEqual({ low: 150, likely: 200, high: 250 });
  });

  it('keeps exact values exact', () => {
    expect(isExact(sumEstimates([exactly(100), exactly(50)]))).toBe(true);
  });
});
