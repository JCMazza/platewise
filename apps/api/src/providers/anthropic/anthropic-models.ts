import { z } from 'zod';
import type { FoodItem, ScanRequest } from '@platewise/core';
import { observedMealSchema, revisedMealSchema, type ObservedMeal, type RevisedMeal } from '../../analysis/observation';
import type { FoodMatcher, MatchTask, MealLanguage, MealVision } from '../../analysis/ports';
import { DESCRIBE_PROMPT, MATCH_PROMPT, REVISE_PROMPT, VISION_PROMPT } from './prompts';
import type { StructuredModel } from './structured-model';

export class AnthropicMealVision implements MealVision {
  constructor(private readonly model: StructuredModel) {}

  observe({ kind, images, note }: ScanRequest, signal: AbortSignal): Promise<ObservedMeal> {
    const context = [`Material: ${kind}, ${images.length} image(s).`];
    if (note) context.push(`Note from the person eating: ${JSON.stringify(note)}`);
    return this.model.generate(observedMealSchema, VISION_PROMPT, [
      ...images.map((image) => ({
        type: 'image' as const,
        source: { type: 'base64' as const, media_type: image.mediaType, data: image.data },
      })),
      { type: 'text', text: context.join('\n') },
    ], signal);
  }
}

export class AnthropicMealLanguage implements MealLanguage {
  constructor(private readonly model: StructuredModel) {}

  observe(text: string, signal: AbortSignal): Promise<ObservedMeal> {
    return this.model.generate(observedMealSchema, DESCRIBE_PROMPT, [{ type: 'text', text }], signal);
  }

  revise(items: readonly FoodItem[], instruction: string, signal: AbortSignal): Promise<RevisedMeal> {
    const current = items.map(({ id, name, grams, confidence, assumption, per100g, weightUnknown }) => ({
      id,
      name,
      grams,
      confidence,
      assumption: assumption ?? null,
      per100g,
      ...(weightUnknown ? { weightUnknown } : {}),
    }));
    return this.model.generate(revisedMealSchema, REVISE_PROMPT, [
      { type: 'text', text: `Current items:\n${JSON.stringify(current)}\n\nCorrection:\n${instruction}` },
    ], signal);
  }
}

const matchSchema = z.object({
  picks: z.array(z.object({ index: z.number().int(), fdcId: z.number().int().nullable() })),
});

export class AnthropicFoodMatcher implements FoodMatcher {
  constructor(private readonly model: StructuredModel) {}

  async match(tasks: readonly MatchTask[], signal: AbortSignal): Promise<(number | undefined)[]> {
    const foods = tasks.map(({ name, candidates }, index) => ({
      index,
      food: name,
      candidates: candidates.map((candidate) => ({ fdcId: candidate.fdcId, name: candidate.name })),
    }));
    const { picks } = await this.model.generate(matchSchema, MATCH_PROMPT, [
      { type: 'text', text: JSON.stringify(foods) },
    ], signal);
    const byIndex = new Map(picks.map((pick) => [pick.index, pick.fdcId ?? undefined]));
    return tasks.map((_, index) => byIndex.get(index));
  }
}
