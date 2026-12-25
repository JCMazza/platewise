import {
  clarificationSchema,
  describeItems,
  type Clarification,
  type DescribeRequest,
  type FoodItem,
  type MealDraft,
  type ReviseRequest,
  type ScanRequest,
} from '@platewise/core';
import { AnalysisError } from './errors';
import { groundItems, nameOf, plausibleGrams, type GroundingDependencies } from './ground-items';
import type { ObservedMeal, RevisedItem } from './observation';
import type { MealLanguage, MealVision } from './ports';

export interface MealAnalyzerDependencies extends GroundingDependencies {
  vision: MealVision;
  language: MealLanguage;
  demo: boolean;
}

/** Below the 90 s after which the app gives up, so the user gets a real answer and no work is paid for in vain. */
const ANALYSIS_DEADLINE_MS = 80_000;

export class MealAnalyzer {
  constructor(private readonly deps: MealAnalyzerDependencies) {}

  async scan(request: ScanRequest): Promise<MealDraft> {
    const signal = AbortSignal.timeout(ANALYSIS_DEADLINE_MS);
    return this.draft(await this.deps.vision.observe(request, signal), signal);
  }

  async describe({ text }: DescribeRequest): Promise<MealDraft> {
    const signal = AbortSignal.timeout(ANALYSIS_DEADLINE_MS);
    return this.draft(await this.deps.language.observe(text, signal), signal);
  }

  async revise({ items, instruction }: ReviseRequest): Promise<MealDraft> {
    const signal = AbortSignal.timeout(ANALYSIS_DEADLINE_MS);
    const revised = await this.deps.language.revise(items, instruction, signal);
    const byId = new Map(items.map((item) => [item.id, item]));
    const continuedIds = new Set<string>();

    const continued = revised.items.map((item) => {
      const existing = item.existingId === null ? undefined : byId.get(item.existingId);
      if (!existing || !item.sameFood || item.statedNutrition) return undefined;
      const adjusted = adjust(existing, item);
      // A model may split one food in two and give both parts its id. The app tells foods apart by
      // their ids, so the second part gets one of its own. It is still the same food, with the same values.
      if (continuedIds.has(existing.id)) return { ...adjusted, id: this.deps.newId(), name: nameOf(item) };
      continuedIds.add(existing.id);
      return adjusted;
    });
    const changed = revised.items.filter((_, index) => !continued[index]);
    const grounded = await groundItems(changed, this.deps, signal);

    let next = 0;
    const result = continued.flatMap((item) => item ?? grounded[next++] ?? []);
    return { title: titleOf(revised.title, result), items: result, demo: this.deps.demo };
  }

  private async draft(meal: ObservedMeal, signal: AbortSignal): Promise<MealDraft> {
    if (meal.items.length === 0) {
      throw new AnalysisError('no-food-found', 'No food or drink was recognized.');
    }
    const items = await groundItems(meal.items, this.deps, signal);
    const clarification = toClarification(meal.clarification);
    return {
      title: titleOf(meal.title, items),
      items,
      ...(clarification ? { clarification } : {}),
      demo: this.deps.demo,
    };
  }
}

function adjust(existing: FoodItem, revised: RevisedItem): FoodItem {
  const { assumption: _previous, ...kept } = existing;
  return {
    ...kept,
    grams: plausibleGrams(revised.grams),
    confidence: revised.confidence,
    ...(revised.assumption ? { assumption: revised.assumption.slice(0, 300) } : {}),
  };
}

function titleOf(title: string, items: readonly FoodItem[]): string {
  return title.trim().slice(0, 200) || describeItems(items.map((item) => item.name));
}

/** A malformed question is dropped rather than failing an otherwise good analysis. */
function toClarification(value: ObservedMeal['clarification']): Clarification | undefined {
  if (!value) return undefined;
  const result = clarificationSchema.safeParse({ ...value, options: value.options.slice(0, 4) });
  return result.success ? result.data : undefined;
}
