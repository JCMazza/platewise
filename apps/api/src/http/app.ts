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
  const tooLarge = (context: Context) => fail(context, 'invalid-request', 'The images are too large.');

  const limited = (scope: 'scans' | 'text'): MiddlewareHandler => {
    return async (context, next) => {
      const deviceId = context.req.header('x-device-id') ?? '';
      if (!DEVICE_ID.test(deviceId)) return fail(context, 'invalid-request', 'Missing or malformed X-Device-Id.');
      // The device id is chosen by the client, so the address limit is what caps abuse.
      const { allowed, retryAfterSeconds } = quota.take({
        [`ip:${clientIp(context)}`]: limits.perIp,
        [`${scope}:${deviceId}`]: limits[scope],
      });
      if (!allowed) {
        context.header('retry-after', String(retryAfterSeconds));
        return fail(
          context,
          'quota-exceeded',
          'Daily analysis limit reached. Search and manual entry still work.',
          retryAfterSeconds,
        );
      }
      return next();
    };
  };

  app.use(secureHeaders());
  app.use(async (context, next) => {
    // The one refusal that is made without the body is the one about its size, and it has to come
    // before anything asks for the body: asking starts the reading. What was announced and is
    // never asked for, Node throws away as it arrives, for a moment, and then closes the connection.
    if (Number(context.req.header('content-length')) > MAX_BODY_BYTES) return tooLarge(context);
    await next();
    // Every other refusal waits until the upload has arrived. A client that is still sending when
    // the answer comes often finds the connection closed instead, and the app then says "offline"
    // where it should say that the daily limit is reached.
    if (!context.res.ok) await discardBody(context.req.raw);
  });
  // For a body that does not announce its size: this counts it while it arrives.
  const countBody = bodyLimit({ maxSize: MAX_BODY_BYTES, onError: tooLarge });
  app.use(async (context, next) => {
    // The count fails when the client hangs up half way. Nobody waits for the answer then, and
    // nothing is wrong with the server, so that stays out of the error log. Only the count is
    // caught here: the rest of the request starts after it, and what fails there is reported.
    const refusal = await countBody(context, async () => undefined).catch(() =>
      fail(context, 'invalid-request', 'The upload did not arrive in full.'),
    );
    return refusal ?? next();
  });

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

/** Reads what is left of a request and throws it away, without holding it in memory. */
async function discardBody(request: Request): Promise<void> {
  // A body that somebody read, or is reading, is theirs.
  if (request.bodyUsed || !request.body || request.body.locked) return;
  // This fails when the client hangs up half way. Then nobody waits for the answer either.
  await request.body.pipeTo(new WritableStream()).catch(() => undefined);
}

function fail(context: Context, code: ApiErrorCode, message: string, retryAfterSeconds?: number) {
  const body: ApiErrorBody = { error: { code, message, ...(retryAfterSeconds ? { retryAfterSeconds } : {}) } };
  return context.json(body, STATUS[code]);
}
