import type { FoodItem } from '@platewise/core';
import type { ObservedItem, ObservedMeal, RevisedMeal } from '../../analysis/observation';
import type { FoodMatcher, MatchTask, MealLanguage, MealVision } from '../../analysis/ports';

/**
 * Stand-ins used when no model key is configured, so the whole app can be tried without one.
 * They ignore the images; the resulting draft carries `demo: true` and the app labels it.
 */
const item = (
  name: string,
  searchQuery: string,
  [low, likely, high]: [number, number, number],
  [kcal, protein, carbs, fat, fiber]: [number, number, number, number, number],
  assumption: string | null = null,
): ObservedItem => ({
  name,
  searchQuery,
  grams: { low, likely, high },
  confidence: assumption ? 'medium' : 'high',
  assumption,
  typicalPer100g: { kcal, protein, carbs, fat, fiber },
  statedNutrition: null,
});

/** The model writes names the way they are shown, so its stand-in does too: "Chicken", also when "chicken" was typed. */
const asWritten = (words: string) => words.charAt(0).toLocaleUpperCase() + words.slice(1);
/** "a banana" names a banana. */
const withoutArticle = (words: string) => words.replace(/^(?:an?|some)\s+/i, '');
/** A sentence longer than this is a description, and no longer the name of a meal. */
const MAX_TITLE_LENGTH = 60;

const SAMPLE_MEAL: ObservedMeal = {
  title: 'Salmon, rice and broccoli',
  items: [
    item('Baked salmon fillet', 'fish salmon baked', [120, 150, 185], [206, 22, 0, 12, 0]),
    item('White rice', 'rice white cooked', [130, 170, 220], [129, 2.7, 28, 0.3, 0.4]),
    item('Broccoli', 'broccoli cooked', [60, 85, 110], [55, 2.4, 7, 2.5, 3], 'Tossed in a little oil'),
  ],
  clarification: { question: 'Was the rice cooked with butter or oil?', options: ['No, plain', 'A little', 'Quite a bit'] },
};

export class DemoMealVision implements MealVision {
  async observe(): Promise<ObservedMeal> {
    return SAMPLE_MEAL;
  }
}

export class DemoMealLanguage implements MealLanguage {
  /** Treats each comma- or "and"-separated part as one 100 g item. */
  async observe(text: string): Promise<ObservedMeal> {
    const names = text.split(/,|\band\b/i).map((part) => withoutArticle(part.trim())).filter(Boolean).slice(0, 10);
    const title = text.trim();
    return {
      title: title.length <= MAX_TITLE_LENGTH ? asWritten(title) : '',
      items: names.map((name) => item(asWritten(name), name, [70, 100, 150], [150, 6, 18, 6, 2], 'Sample data')),
      clarification: null,
    };
  }

  /** Understands "half" and "double" only; anything else leaves the meal unchanged. */
  async revise(items: readonly FoodItem[], instruction: string): Promise<RevisedMeal> {
    const factor = /half/i.test(instruction) ? 0.5 : /double|twice/i.test(instruction) ? 2 : 1;
    return {
      title: '',
      items: items.map((current) => ({
        existingId: current.id,
        sameFood: true,
        name: current.name,
        searchQuery: current.name,
        grams: {
          low: current.grams.low * factor,
          likely: current.grams.likely * factor,
          high: current.grams.high * factor,
        },
        confidence: current.confidence,
        assumption: current.assumption ?? null,
        typicalPer100g: current.per100g,
        statedNutrition: null,
      })),
    };
  }
}

/** Takes the top search result. */
export class FirstCandidateMatcher implements FoodMatcher {
  async match(tasks: readonly MatchTask[]): Promise<(number | undefined)[]> {
    return tasks.map((task) => task.candidates[0]?.fdcId);
  }
}
