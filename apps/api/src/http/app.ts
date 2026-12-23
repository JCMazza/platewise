import {
  describeRequestSchema,
  reviseRequestSchema,
  scanRequestSchema,
  type ApiErrorBody,
  type ApiErrorCode,
} from '@platewise/core';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import { AnalysisError } from '../analysis/errors';
import type { MealAnalyzer } from '../analysis/meal-analyzer';
import type { Quota } from './daily-quota';

const MAX_BODY_BYTES = 13 * 1024 * 1024;
const DEVICE_ID = /^[A-Za-z0-9-]{16,64}$/;

const STATUS: Record<ApiErrorCode, ContentfulStatusCode> = {
  'invalid-request': 400,
  'not-found': 404,
  'no-food-found': 422,
  declined: 422,
  'quota-exceeded': 429,
  busy: 503,
  internal: 500,
};

export interface AppDependencies {
  analyzer: MealAnalyzer;
  quota: Quota;
  limits: { scans: number; text: number; perIp: number };
  clientIp: (context: Context) => string;
  /** Receives unexpected errors only. Never pass request bodies to it: they contain photos. */
  logError: (error: unknown) => void;
  demo: boolean;
}

export function createApp({ analyzer, quota, limits, clientIp, logError, demo }: AppDependencies): Hono {
  const app = new Hono();

  const limited = (scope: 'scans' | 'text'): MiddlewareHandler => {
    return async (context, next) => {
      const deviceId = context.req.header('x-device-id') ?? '';
      if (!DEVICE_ID.test(deviceId)) return fail(context, 'invalid-request', 'Missing or malformed X-Device-Id.');
      // The device id is chosen by the client, so the address limit is what caps abuse.
      const decision = [
        quota.take(`ip:${clientIp(context)}`, limits.perIp),
        quota.take(`${scope}:${deviceId}`, limits[scope]),
      ].find(({ allowed }) => !allowed);
      if (decision) {
        context.header('retry-after', String(decision.retryAfterSeconds));
        return fail(
          context,
          'quota-exceeded',
          'Daily analysis limit reached. Search and manual entry still work.',
          decision.retryAfterSeconds,
        );
      }
      return next();
    };
  };

  app.use(secureHeaders());
  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (context) => fail(context, 'invalid-request', 'The images are too large.'),
    }),
  );

  app.get('/health', (context) => context.json({ status: 'ok', demo }));

  app.post('/v1/meals/scan', limited('scans'), async (context) =>
    context.json(await analyzer.scan(await readBody(context, scanRequestSchema))),
  );
  app.post('/v1/meals/describe', limited('text'), async (context) =>
    context.json(await analyzer.describe(await readBody(context, describeRequestSchema))),
  );
  app.post('/v1/meals/revise', limited('text'), async (context) =>
    context.json(await analyzer.revise(await readBody(context, reviseRequestSchema))),
  );
  app.notFound((context) => fail(context, 'not-found', 'Unknown endpoint.'));
  app.onError((error, context) => {
    if (error instanceof AnalysisError) {
      if (error.cause) logError(error.cause);
      return fail(context, error.code, error.message);
    }
    logError(error);
    return fail(context, 'internal', 'Something went wrong on our side.');
  });

  return app;
}

async function readBody<Schema extends z.ZodType>(context: Context, schema: Schema): Promise<z.infer<Schema>> {
  const body: unknown = await context.req.json().catch(() => undefined);
  const result = schema.safeParse(body);
  if (!result.success) throw new AnalysisError('invalid-request', z.prettifyError(result.error));
  return result.data;
}

function fail(context: Context, code: ApiErrorCode, message: string, retryAfterSeconds?: number) {
  const body: ApiErrorBody = { error: { code, message, ...(retryAfterSeconds ? { retryAfterSeconds } : {}) } };
  return context.json(body, STATUS[code]);
}
