import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import { AnalysisError } from '../../analysis/errors';

export interface ModelSettings {
  model: string;
  effort: 'low' | 'medium' | 'high';
  /** Lets the API retry a declined request on another model. Haiku models do not support it. */
  fallbacks: boolean;
}

const MAX_TOKENS = 16_000;
const ATTEMPTS = 2;

/** One request in, one schema-valid object out. The only code that talks to the Anthropic SDK. */
export class StructuredModel {
  constructor(
    private readonly client: Anthropic,
    private readonly settings: ModelSettings,
  ) {}

  async generate<Schema extends z.ZodType>(
    schema: Schema,
    system: string,
    content: Anthropic.Beta.BetaContentBlockParam[],
    signal: AbortSignal,
  ): Promise<z.infer<Schema>> {
    // The SDK already retries network and overload errors. This loop covers a completed
    // response whose output is unusable, which it does not retry.
    for (let attempt = 1; ; attempt += 1) {
      const output = await this.attempt(schema, system, content, signal);
      if (output !== undefined) return output;
      if (attempt === ATTEMPTS) throw new AnalysisError('busy', 'The analysis did not complete. Please try again.');
    }
  }

  private async attempt<Schema extends z.ZodType>(
    schema: Schema,
    system: string,
    content: Anthropic.Beta.BetaContentBlockParam[],
    signal: AbortSignal,
  ): Promise<z.infer<Schema> | undefined> {
    const response = await this.send(schema, system, content, signal);
    if (response.stop_reason === 'refusal') {
      throw new AnalysisError('declined', 'This could not be analysed. You can still add the food manually.');
    }
    if (response.stop_reason !== 'end_turn') return undefined;
    const text = response.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('');
    const result = schema.safeParse(parseJson(text));
    return result.success ? result.data : undefined;
  }

  /**
   * Uses `create` rather than the SDK's `parse`: that one parses before returning, so a refusal
   * with partial text would surface as a JSON error and be retried.
   */
  private async send(schema: z.ZodType, system: string, content: Anthropic.Beta.BetaContentBlockParam[], signal: AbortSignal) {
    const { model, effort, fallbacks } = this.settings;
    const { type, schema: jsonSchema } = betaZodOutputFormat(schema);
    try {
      return await this.client.beta.messages.create({
        model,
        max_tokens: MAX_TOKENS,
        system,
        output_config: { effort, format: { type, schema: jsonSchema } },
        messages: [{ role: 'user', content }],
        ...(fallbacks ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      }, { signal });
    } catch (error) {
      if (error instanceof Anthropic.APIUserAbortError) {
        throw new AnalysisError('busy', 'The analysis took too long. Please try again.', { cause: error });
      }
      if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
        throw new AnalysisError('busy', 'Analysis is busy right now. Please try again shortly.', { cause: error });
      }
      if (error instanceof Anthropic.APIConnectionError) {
        throw new AnalysisError('busy', 'The analysis service could not be reached.', { cause: error });
      }
      // Authentication, permission and malformed-request errors are ours to fix, not the user's.
      throw error;
    }
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
