import type { ApiErrorCode } from '@platewise/core';

/** A failure with a meaning the app can act on. Anything else is reported as `internal`. */
export class AnalysisError extends Error {
  override readonly name = 'AnalysisError';

  constructor(
    readonly code: ApiErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
