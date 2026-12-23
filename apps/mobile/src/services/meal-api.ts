import {
  apiErrorSchema,
  mealDraftSchema,
  type ApiErrorCode,
  type FoodItem,
  type MealDraft,
  type ScanRequest,
} from '@platewise/core';

export type MealApiErrorCode = ApiErrorCode | 'offline' | 'consent-required';

export class MealApiError extends Error {
  override readonly name = 'MealApiError';

  constructor(
    readonly code: MealApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface MealApi {
  scan(request: ScanRequest): Promise<MealDraft>;
  describe(text: string): Promise<MealDraft>;
  revise(items: FoodItem[], instruction: string): Promise<MealDraft>;
}

export interface MealApiOptions {
  baseUrl: string;
  deviceId: () => Promise<string>;
  /** Checked on every call that reaches an AI model, whatever screen it came from. */
  hasAiConsent: () => Promise<boolean>;
  fetchFn?: typeof fetch;
}

const ANALYSIS_TIMEOUT_MS = 90_000;

export class HttpMealApi implements MealApi {
  constructor(private readonly options: MealApiOptions) {}

  scan(request: ScanRequest): Promise<MealDraft> {
    return this.analyze('/v1/meals/scan', request);
  }

  describe(text: string): Promise<MealDraft> {
    return this.analyze('/v1/meals/describe', { text });
  }

  revise(items: FoodItem[], instruction: string): Promise<MealDraft> {
    return this.analyze('/v1/meals/revise', { items, instruction });
  }

  private async analyze(path: string, body: unknown): Promise<MealDraft> {
    const { baseUrl, deviceId, hasAiConsent, fetchFn = fetch } = this.options;
    if (!(await hasAiConsent())) throw new MealApiError('consent-required', 'AI analysis is turned off.');

    const headers = { 'x-device-id': await deviceId(), 'content-type': 'application/json' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ANALYSIS_TIMEOUT_MS);
    try {
      const response = await fetchFn(baseUrl + path, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      const payload: unknown = await response.json().catch(() => undefined);
      if (!response.ok) throw toApiError(payload);
      const result = mealDraftSchema.safeParse(payload);
      if (!result.success) throw new MealApiError('internal', 'The server sent an unexpected answer.');
      return result.data;
    } catch (error) {
      if (error instanceof MealApiError) throw error;
      if (controller.signal.aborted) throw new MealApiError('busy', 'That took too long. Please try again.');
      throw new MealApiError('offline', 'Could not reach the server. Check your connection and try again.');
    } finally {
      clearTimeout(timer);
    }
  }
}

function toApiError(payload: unknown): MealApiError {
  const result = apiErrorSchema.safeParse(payload);
  if (!result.success) return new MealApiError('internal', 'The server had a problem. Please try again.');
  return new MealApiError(result.data.error.code, result.data.error.message);
}
