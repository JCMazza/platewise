import { z } from 'zod';

const limit = (fallback: number) => z.coerce.number().int().positive().default(fallback);
/** The name invites a yes or no, so that is understood as well: one proxy or none. */
const proxies = z.union([z.stringbool().transform(Number), z.coerce.number().int().nonnegative()]).default(0);

const configSchema = z.object({
  ANTHROPIC_API_KEY: z.string().trim().optional(),
  VISION_MODEL: z.string().min(1).default('claude-opus-5-6'),
  VISION_EFFORT: z.enum(['low', 'medium', 'high']).default('medium'),
  TEXT_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  DAILY_SCANS_PER_DEVICE: limit(30),
  DAILY_TEXT_REQUESTS_PER_DEVICE: limit(150),
  DAILY_REQUESTS_PER_IP: limit(600),
  TRUST_PROXY: proxies,
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: Record<string, string | undefined>): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  return result.data;
}
