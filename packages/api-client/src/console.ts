/**
 * Sign-in for the four Next consoles (clinic, ops, governance, insurer).
 *
 * Tokens live in `sessionStorage`: a reload keeps the session, closing the
 * tab ends it (FRONTEND-API §3: memory, refreshed on load, never
 * localStorage). The server applies the 15-minute idle timeout on its side as
 * well; a session it has ended surfaces as `onSessionLost`.
 */

import { createAuthClient, type ServerSession } from './auth';
import { isApiError } from './errors';
import { createHttpClient, type AppName, type HttpClient } from './http';
import { keyValueTokenStore, memoryTokenStore, webStorage } from './tokens';

export type ConsoleApp = Extract<AppName, 'clinic' | 'ops' | 'governance' | 'insurer'>;

export type ConsoleSignIn =
  | { ok: true; session: ServerSession }
  | { ok: false; reason: 'invalid_code' | 'expired' | 'too_many_attempts' | 'unknown_account'; message: string };

export type ConsoleBackend = {
  http: HttpClient;
  /** Sends the SMS. Rejects with the server's `ApiError` (e.g. `unknown_account`) when it refuses. */
  requestOtp(phone: string): Promise<void>;
  verifyOtp(phone: string, code: string): Promise<ConsoleSignIn>;
  /** The stored session, refreshed if needed; null when signed out or revoked. */
  restore(): Promise<ServerSession | null>;
  signOut(): Promise<void>;
  onSessionLost(cb: () => void): () => void;
};

function browserTokens(app: ConsoleApp) {
  const storage = typeof window !== 'undefined' ? window.sessionStorage : undefined;
  return storage ? keyValueTokenStore(webStorage(storage), `doctoli.${app}.tokens`) : memoryTokenStore();
}

export function createConsoleBackend(app: ConsoleApp, baseUrl: string): ConsoleBackend {
  const listeners = new Set<() => void>();
  const http = createHttpClient({
    baseUrl,
    tokens: browserTokens(app),
    onSessionLost: () => listeners.forEach((l) => l()),
  });
  const auth = createAuthClient(http, app);

  return {
    http,

    // The server refuses an unknown number at request time (404
    // `unknown_account`, no SMS sent). The error propagates so the phone step
    // shows the server's message at once, instead of asking for a code that
    // will never arrive.
    async requestOtp(phone) {
      await auth.requestOtp(phone);
    },

    async verifyOtp(phone, code) {
      try {
        const result = await auth.verifyOtp(phone, code);
        return { ok: true, session: result.session };
      } catch (error) {
        if (!isApiError(error)) throw error;
        const reason =
          error.code === 'wrong_otp'
            ? 'invalid_code'
            : error.code === 'otp_expired'
              ? 'expired'
              : error.code === 'otp_locked' || error.code === 'too_many_requests'
                ? 'too_many_attempts'
                : error.code === 'unknown_account' || error.code === 'forbidden'
                  ? 'unknown_account'
                  : undefined;
        if (!reason) throw error;
        return { ok: false, reason, message: error.message };
      }
    },

    async restore() {
      try {
        return await auth.restore();
      } catch {
        return null;
      }
    },

    signOut: () => auth.logout(),

    onSessionLost(cb) {
      listeners.add(cb);
      return () => void listeners.delete(cb);
    },
  };
}

/**
 * Reads `NEXT_PUBLIC_API_URL`. Must be passed the literal
 * `process.env.NEXT_PUBLIC_API_URL` from the app: Next inlines only that form.
 */
export function apiUrlFrom(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}
