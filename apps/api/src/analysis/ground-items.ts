import {
  kcalFromMacros,
  per100gFrom,
  toEstimate,
  type CatalogFood,
  type Confidence,
  type Estimate,
  type FoodCatalog,
  type FoodItem,
  type Nutrients,
} from '@platewise/core';
import type { ObservedItem } from './observation';
import type { FoodMatcher } from './ports';

const CANDIDATES_PER_ITEM = 8;
/** Pure fat is about 900 kcal per 100 g; nothing edible is denser. */
const MAX_KCAL_PER_100G = 902;
const MAX_ITEM_GRAMS = 5000;
/** A match this far from what the model expected is probably the wrong preparation. */
const SUSPICIOUS_RATIO = 2;
const SUSPICIOUS_KCAL_GAP = 60;

export interface GroundingDependencies {
  catalog: FoodCatalog;
  matcher: FoodMatcher;
  newId: () => string;
  onMatcherFailure: (error: unknown) => void;
}

/**
 * Turns what a model saw into loggable items. The model decides what the food is and how much of
 * it there is; the calories come from the database and are multiplied here, in code.
 */
export async function groundItems(
  observed: readonly ObservedItem[],
  { catalog, matcher, newId, onMatcherFailure }: GroundingDependencies,
  signal: AbortSignal,
): Promise<FoodItem[]> {
  const candidates = observed.map((item) => (item.statedNutrition ? [] : findCandidates(item, catalog)));
  const searchable = observed.flatMap((item, index) => (candidates[index]?.length ? [{ item, index }] : []));

  const matches = new Map<number, CatalogFood>();
  if (searchable.length > 0) {
    try {
      const picks = await matcher.match(
        searchable.map(({ item, index }) => ({ name: item.name, candidates: candidates[index] ?? [] })),
        signal,
      );
      searchable.forEach(({ index }, position) => {
        // Only accept an id we offered: a model can return one that was never in the list.
        const match = candidates[index]?.find((food) => food.fdcId === picks[position]);
        if (match) matches.set(index, match);
      });
    } catch (error) {
      // The scan is still useful with typical values, which are labelled as an estimate.
      onMatcherFailure(error);
    }
  }

  return observed.map((item, index) => toFoodItem(item, matches.get(index), newId()));
}

function findCandidates(item: ObservedItem, catalog: FoodCatalog): CatalogFood[] {
  const found = [
    ...catalog.search(item.searchQuery, CANDIDATES_PER_ITEM),
    ...catalog.search(item.name, CANDIDATES_PER_ITEM / 2),
  ];
  return [...new Map(found.map((food) => [food.fdcId, food])).values()];
}

/** The weight a model gave, in order and within what one food of a meal can weigh. */
export function plausibleGrams({ low, likely, high }: ObservedItem['grams']): Estimate {
  const cap = (grams: number) => Math.min(grams, MAX_ITEM_GRAMS);
  return toEstimate(cap(low), cap(likely), cap(high));
}

export function nameOf({ name }: Pick<ObservedItem, 'name'>): string {
  return name.trim().slice(0, 200) || 'Food';
}

function toFoodItem(item: ObservedItem, match: CatalogFood | undefined, id: string): FoodItem {
  const base = {
    id,
    name: nameOf(item),
    grams: plausibleGrams(item.grams),
    confidence: item.confidence,
    ...(item.assumption ? { assumption: item.assumption.slice(0, 300) } : {}),
    portions: match?.portions ?? [],
  };
  const typical = sanitize(item.typicalPer100g);

  const label = item.statedNutrition && fromStatedNutrition(item, base.grams.likely, typical);
  if (label) return { ...base, per100g: label, source: { kind: 'label' }, ...describeGaps(item) };
  if (match) {
    return {
      ...base,
      per100g: match.per100g,
      source: { kind: 'usda', fdcId: match.fdcId, name: match.name },
      confidence: isSuspicious(match.per100g, typical) ? 'low' : base.confidence,
    };
  }
  return { ...base, per100g: typical, source: { kind: 'model-estimate' }, confidence: atMostMedium(base.confidence) };
}

function fromStatedNutrition(item: ObservedItem, likelyGrams: number, typical: Nutrients): Nutrients | undefined {
  const stated = item.statedNutrition;
  if (!stated) return undefined;
  const grams = stated.grams && stated.grams > 0 ? stated.grams : likelyGrams;
  if (!(grams > 0) || !(stated.kcal >= 0)) return undefined;
  // With calories alone, the typical macros are scaled so that they add up to those calories.
  const hasMacros = [stated.protein, stated.carbs, stated.fat].some((value) => value !== null);
  const scale = !hasMacros && typical.kcal > 0 ? stated.kcal / typical.kcal : grams / 100;
  const orTypical = (value: number | null, key: keyof Nutrients) => (value !== null && value >= 0 ? value : typical[key] * scale);
  const per100g = per100gFrom(
    {
      kcal: stated.kcal,
      protein: orTypical(stated.protein, 'protein'),
      carbs: orTypical(stated.carbs, 'carbs'),
      fat: orTypical(stated.fat, 'fat'),
      fiber: orTypical(stated.fiber, 'fiber'),
    },
    grams,
  );
  // An impossible density means the weight or the number was misread. Labels round to 10 kcal.
  if (stated.kcal > (grams * MAX_KCAL_PER_100G) / 100 + 5) return undefined;
  return { ...per100g, kcal: Math.min(per100g.kcal, MAX_KCAL_PER_100G) };
}

/** Says so when part of the values did not come from the label. */
function describeGaps({ statedNutrition: stated, assumption }: ObservedItem): { assumption?: string } {
  if (!stated || [stated.protein, stated.carbs, stated.fat].every((value) => value !== null)) return {};
  const gap = 'Protein, carbs or fat were not stated and are estimated.';
  return { assumption: assumption ? `${assumption.slice(0, 300 - gap.length - 2).replace(/[.\s]+$/, '')}. ${gap}` : gap };
}

function sanitize(nutrients: Nutrients): Nutrients {
  const clamp = (value: number, max: number) => (Number.isFinite(value) ? Math.min(Math.max(0, value), max) : 0);
  const macros = {
    protein: clamp(nutrients.protein, 100),
    carbs: clamp(nutrients.carbs, 100),
    fat: clamp(nutrients.fat, 100),
    fiber: clamp(nutrients.fiber, 100),
  };
  const kcal = clamp(nutrients.kcal, MAX_KCAL_PER_100G);
  return { ...macros, kcal: kcal > 0 ? kcal : Math.min(kcalFromMacros(macros), MAX_KCAL_PER_100G) };
}

function isSuspicious(matched: Nutrients, typical: Nutrients): boolean {
  const [low, high] = [matched.kcal, typical.kcal].sort((a, b) => a - b) as [number, number];
  return high - low > SUSPICIOUS_KCAL_GAP && high > low * SUSPICIOUS_RATIO;
}

function atMostMedium(confidence: Confidence): Confidence {
  return confidence === 'high' ? 'medium' : confidence;
}
