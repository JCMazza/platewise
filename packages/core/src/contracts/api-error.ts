import { z } from 'zod';

export const apiErrorCodeSchema = z.enum([
  'invalid-request',
  'not-found',
  'no-food-found',
  'declined',
  'quota-exceeded',
  'busy',
  'internal',
]);
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: apiErrorCodeSchema,
    message: z.string(),
    retryAfterSeconds: z.number().int().positive().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof apiErrorSchema>;
