import { z } from 'zod';
import { foodItemSchema, totalNutrients } from './food-item';
import { sumNutrients, type Nutrients } from '../nutrition/nutrients';

export const MEAL_SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export const mealSlotSchema = z.enum(MEAL_SLOTS);
export type MealSlot = z.infer<typeof mealSlotSchema>;

export const mealOriginSchema = z.enum(['photo', 'screenshot', 'video', 'text', 'barcode', 'search', 'manual']);
export type MealOrigin = z.infer<typeof mealOriginSchema>;

/** Calendar day in the user's own time zone, `YYYY-MM-DD`. */
export const daySchema = z.iso.date();
export type Day = z.infer<typeof daySchema>;

export const mealSchema = z.object({
  id: z.string().min(1),
  day: daySchema,
  slot: mealSlotSchema,
  title: z.string().trim().min(1).max(200),
  origin: mealOriginSchema,
  items: z.array(foodItemSchema).min(1),
  createdAt: z.iso.datetime(),
});
export type Meal = z.infer<typeof mealSchema>;

export function mealsTotal(meals: readonly Meal[]): Nutrients {
  return sumNutrients(meals.map((meal) => totalNutrients(meal.items)));
}

export function slotForHour(hour: number): MealSlot {
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 15) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}

/** A short title built from the items, for meals the user did not name. */
export function describeItems(names: readonly string[]): string {
  const [first, second, ...rest] = names;
  if (!first) return 'Meal';
  if (!second) return first;
  return rest.length === 0 ? `${first} and ${second}` : `${first}, ${second} + ${rest.length} more`;
}
