/**
 * Every backend error has the body `{ code, message, details? }`.
 *
 * `message` is French and may be shown to the user as-is; branch on `code`,
 * which is stable. `requestId` is the `X-Request-Id` header, to quote to
 * support. See docs/FRONTEND-API.md §2.1.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;
  /** Seconds, from `Retry-After` on a 429. */
  readonly retryAfterSec?: number;

  constructor(init: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
    retryAfterSec?: number;
  }) {
    super(init.message);
    this.name = 'ApiError';
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.requestId = init.requestId;
    this.retryAfterSec = init.retryAfterSec;
  }
}

/** The request never reached the server, or no answer came back. */
export const NETWORK_ERROR_CODE = 'network_error';
export const NETWORK_ERROR_MESSAGE =
  'Connexion impossible. Vérifiez votre réseau et réessayez.';

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}

/** True for the two codes after which the stored session is no longer usable. */
export function isSessionError(error: unknown): boolean {
  return isApiError(error, 'unauthenticated') || isApiError(error, 'session_expired');
}
