import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { serve } from '@hono/node-server';
import { getConnInfo } from '@hono/node-server/conninfo';
import { usdaCatalog } from '@platewise/core/catalog/usda';
import { MealAnalyzer } from './analysis/meal-analyzer';
import type { FoodMatcher, MealLanguage, MealVision } from './analysis/ports';
import { loadConfig, type Config } from './config';
import { createApp } from './http/app';
import { quotaAddress } from './http/quota-address';
import { InMemoryDailyQuota } from './http/daily-quota';
import { AnthropicFoodMatcher, AnthropicMealLanguage, AnthropicMealVision } from './providers/anthropic/anthropic-models';
import { StructuredModel } from './providers/anthropic/structured-model';
import { DemoMealLanguage, DemoMealVision, FirstCandidateMatcher } from './providers/demo/demo-models';

interface Models {
  vision: MealVision;
  language: MealLanguage;
  matcher: FoodMatcher;
}

function createModels(config: Config): Models {
  if (!config.ANTHROPIC_API_KEY) {
    return { vision: new DemoMealVision(), language: new DemoMealLanguage(), matcher: new FirstCandidateMatcher() };
  }
  const client = new Anthropic({ apiKey: config.ANTHROPIC_API_KEY, timeout: 75_000, maxRetries: 1 });
  const supportsFallbacks = (model: string) => !model.includes('haiku');
  const vision = new StructuredModel(client, {
    model: config.VISION_MODEL,
    effort: config.VISION_EFFORT,
    fallbacks: supportsFallbacks(config.VISION_MODEL),
  });
  const text = new StructuredModel(client, {
    model: config.TEXT_MODEL,
    effort: 'low',
    fallbacks: supportsFallbacks(config.TEXT_MODEL),
  });
  return {
    vision: new AnthropicMealVision(vision),
    language: new AnthropicMealLanguage(text),
    matcher: new AnthropicFoodMatcher(text),
  };
}

const config = loadConfig(process.env);
const demo = !config.ANTHROPIC_API_KEY;
const logError = (error: unknown) => {
  console.error(error);
};

const app = createApp({
  analyzer: new MealAnalyzer({
    ...createModels(config),
    catalog: usdaCatalog(),
    newId: randomUUID,
    onMatcherFailure: logError,
    demo,
  }),
  quota: new InMemoryDailyQuota(),
  limits: {
    scans: config.DAILY_SCANS_PER_DEVICE,
    text: config.DAILY_TEXT_REQUESTS_PER_DEVICE,
    perIp: config.DAILY_REQUESTS_PER_IP,
  },
  clientIp: (context) =>
    quotaAddress(
      (config.TRUST_PROXY && context.req.header('x-forwarded-for')?.split(',')[0]?.trim()) ||
        getConnInfo(context).remote.address ||
        'unknown',
    ),
  logError,
  demo,
});

serve({ fetch: app.fetch, port: config.PORT }, ({ port }) => {
  console.log(`Platewise API on http://localhost:${port}${demo ? ' (demo mode: no ANTHROPIC_API_KEY, sample data only)' : ''}`);
});
