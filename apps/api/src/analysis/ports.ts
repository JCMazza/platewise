import type { FoodItem, ScanRequest } from '@platewise/core';
import type { ObservedMeal, RevisedMeal } from './observation';

/** Every call takes the signal that ends the whole analysis, so no work outlives the answer. */

/** Looks at images. The expensive model, used once per scan. */
export interface MealVision {
  observe(scan: ScanRequest, signal: AbortSignal): Promise<ObservedMeal>;
}

/** Understands text. A small, cheap model. */
export interface MealLanguage {
  observe(text: string, signal: AbortSignal): Promise<ObservedMeal>;
  revise(items: readonly FoodItem[], instruction: string, signal: AbortSignal): Promise<RevisedMeal>;
}

export interface MatchTask {
  name: string;
  candidates: readonly { fdcId: number; name: string }[];
}

/** Picks the database entry for each food: one result per task, `undefined` if none fits. */
export interface FoodMatcher {
  match(tasks: readonly MatchTask[], signal: AbortSignal): Promise<(number | undefined)[]>;
}
