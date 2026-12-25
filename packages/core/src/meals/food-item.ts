import { z } from 'zod';
import { estimateSchema, exactly, scaleEstimate, sumEstimates, type Estimate } from '../nutrition/estimate';
import { nutrientsFor, nutrientsSchema, per100gFrom, sumNutrients, type Nutrients } from '../nutrition/nutrients';

/** Where the nutrition values came from. Shown on every item so a number can always be traced. */
export const nutritionSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('usda'), fdcId: z.number().int(), name: z.string() }),
  z.object({ kind: z.literal('open-food-facts'), barcode: z.string(), name: z.string() }),
  z.object({ kind: z.literal('label') }),
  z.object({ kind: z.literal('model-estimate') }),
  z.object({ kind: z.literal('custom') }),
]);
export type NutritionSource = z.infer<typeof nutritionSourceSchema>;

export const portionSchema = z.object({ label: z.string().min(1), grams: z.number().positive() });
export type Portion = z.infer<typeof portionSchema>;

export const confidenceSchema = z.enum(['high', 'medium', 'low']);
export type Confidence = z.infer<typeof confidenceSchema>;

export const foodItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  grams: estimateSchema,
  per100g: nutrientsSchema,
  source: nutritionSourceSchema,
  confidence: confidenceSchema,
  /** What the estimate assumes, e.g. "cooked in about 1 tbsp of oil". */
  assumption: z.string().max(300).optional(),
  portions: z.array(portionSchema).max(12).default([]),
  /** The user gave values for a portion but no weight: 100 g then stands for one portion. */
  weightUnknown: z.boolean().optional(),
});
export type FoodItem = z.infer<typeof foodItemSchema>;

export function itemNutrients(item: FoodItem): Nutrients {
  return nutrientsFor(item.per100g, item.grams.likely);
}

export function itemKcal(item: FoodItem): Estimate {
  return scaleEstimate(item.grams, item.per100g.kcal / 100);
}

/**
 * Every food counts with whole kcal, as it is shown. Rounded only at the end, a list of five foods with 145.5 kcal each would
 * say 146 five times and 728 above them.
 */
export function totalNutrients(items: readonly FoodItem[]): Nutrients {
  const total = sumNutrients(items.map(itemNutrients));
  return { ...total, kcal: items.reduce((sum, item) => sum + Math.round(itemNutrients(item).kcal), 0) };
}

export function totalKcal(items: readonly FoodItem[]): Estimate {
  return sumEstimates(items.map(itemKcal));
}

/** The user told us the weight, so the uncertainty about it is gone. */
export function withGrams(item: FoodItem, grams: number): FoodItem {
  return { ...item, grams: exactly(Math.max(0, grams)) };
}

/** Records the real weight of a portion whose nutrition was entered without one. */
export function withKnownWeight(item: FoodItem, grams: number): FoodItem {
  const { weightUnknown: _unknown, ...known } = item;
  return { ...known, grams: exactly(grams), per100g: per100gFrom(itemNutrients(item), grams) };
}

/** Takes the weight back: what the item adds up to counts as one portion again. */
export function withUnknownWeight(item: FoodItem): FoodItem {
  return { ...item, grams: exactly(100), per100g: itemNutrients(item), weightUnknown: true };
}

/** "I ate half of it": scales the portion and keeps the relative uncertainty. */
export function scaleItem(item: FoodItem, factor: number): FoodItem {
  return { ...item, grams: scaleEstimate(item.grams, Math.max(0, factor)) };
}
