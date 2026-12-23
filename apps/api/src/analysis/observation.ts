import { z } from 'zod';

/**
 * What the models report. These schemas are sent as structured-output formats, so they stay free
 * of numeric bounds; `ground-items.ts` clamps and orders the values.
 */
const per100gSchema = z.object({
  kcal: z.number(),
  protein: z.number(),
  carbs: z.number(),
  fat: z.number(),
  fiber: z.number(),
});

const statedNutritionSchema = z
  .object({
    grams: z.number().nullable().describe('Weight the values refer to. Null when none is given: the values then cover the whole amount in grams.likely'),
    kcal: z.number(),
    protein: z.number().nullable(),
    carbs: z.number().nullable(),
    fat: z.number().nullable(),
    fiber: z.number().nullable(),
  })
  .describe('Nutrition values printed in the image or given by the user, never your own estimate');

export const observedItemSchema = z.object({
  name: z.string().describe('Short everyday name, e.g. "Grilled chicken breast"'),
  searchQuery: z.string().describe('Plain food-database words, e.g. "chicken breast grilled"'),
  grams: z.object({ low: z.number(), likely: z.number(), high: z.number() }).describe('Edible weight as served'),
  confidence: z.enum(['high', 'medium', 'low']),
  assumption: z.string().nullable().describe('What had to be assumed, e.g. "cooked in 1 tbsp of oil"'),
  typicalPer100g: per100gSchema.describe('Typical composition, used only if no database entry fits'),
  statedNutrition: statedNutritionSchema.nullable(),
});
export type ObservedItem = z.infer<typeof observedItemSchema>;

export const observedMealSchema = z.object({
  title: z.string(),
  items: z.array(observedItemSchema).describe('Empty when there is no food or drink'),
  clarification: z
    .object({ question: z.string(), options: z.array(z.string()) })
    .nullable()
    .describe('The single question whose answer would change the calories most, or null'),
});
export type ObservedMeal = z.infer<typeof observedMealSchema>;

export const revisedMealSchema = z.object({
  title: z.string(),
  items: z.array(
    observedItemSchema.extend({
      existingId: z.string().nullable().describe('id of the current item this one continues, or null if new'),
      sameFood: z.boolean().describe('True when only the amount changed, so its nutrition data still applies'),
    }),
  ),
});
export type RevisedMeal = z.infer<typeof revisedMealSchema>;
export type RevisedItem = RevisedMeal['items'][number];
