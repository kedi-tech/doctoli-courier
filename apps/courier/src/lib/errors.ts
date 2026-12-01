import { isApiError } from '@doctoli/api-client/errors';
import { InvalidTransitionError } from '@doctoli/domain/order';

/**
 * An error whose message is already written for the courier, in French.
 * Throw this (not a bare Error) when the text is meant to reach the screen.
 *
 * A copy of the pharmacy app's class, deliberately not shared yet: the two
 * apps translate different domain errors and will drift.
 */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UserFacingError';
  }
}

const GENERIC = 'Une erreur est survenue. Réessayez.';

/** What to show the courier for a caught error. */
export function userMessage(error: unknown): string {
  if (error instanceof UserFacingError) return error.message;
  // The server's `message` is French and written to be shown as is (FRONTEND-API §2.1).
  if (isApiError(error)) return error.message;
  if (error instanceof InvalidTransitionError) {
    return 'Cette action n’est plus possible : le statut de la course a changé.';
  }
  return GENERIC;
}
