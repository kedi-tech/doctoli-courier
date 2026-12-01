/**
 * SMS-OTP sign-in, shared by all seven apps (FRONTEND-API §3).
 *
 * The server identifies a challenge by phone + app, not by a challenge id, so
 * `requestOtp` returns the phone back as the challenge handle and `verifyOtp`
 * takes it again: the app-level `OtpChallenge.challengeId` can carry it
 * unchanged.
 */

import { ApiError, isApiError } from './errors';
import type { AppName, HttpClient } from './http';

export type OtpRequestResponse = {
  sent: boolean;
  /** Masked, e.g. `+224 620 •• •• 01`. */
  to: string;
  expiresInSec: number;
  retryAfterSec: number;
};

export type ServerSession = {
  accountId: string;
  app: AppName;
  role: string;
  phone: string;
  fullName: string | null;
  establishmentId: string | null;
  insurerId: string | null;
  patientId: string | null;
  courierId: string | null;
  idleTimeoutSec: number | null;
  /** Patient only. */
  needsConsent?: boolean;
  needsProfile?: boolean;
  insurance?: string;
  [extra: string]: unknown;
};

export type VerifyOtpResponse = {
  tokenType: 'Bearer';
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  session: ServerSession;
};

export type AuthClient = {
  requestOtp(phone: string): Promise<OtpRequestResponse>;
  verifyOtp(phone: string, code: string): Promise<VerifyOtpResponse>;
  /** Restores a session from the stored refresh token, without OTP. Null when signed out. */
  restore(): Promise<ServerSession | null>;
  me(): Promise<ServerSession>;
  logout(): Promise<void>;
};

export function createAuthClient(http: HttpClient, app: AppName): AuthClient {
  return {
    requestOtp(phone) {
      return http.post<OtpRequestResponse>('/auth/otp/request', { phone, app }, { auth: false });
    },

    async verifyOtp(phone, code) {
      const result = await http.post<VerifyOtpResponse>(
        '/auth/otp/verify',
        { phone, app, code },
        { auth: false },
      );
      await http.tokens.save({ accessToken: result.accessToken, refreshToken: result.refreshToken });
      return result;
    },

    async restore() {
      const stored = await http.tokens.load();
      if (!stored) return null;
      try {
        return await http.get<ServerSession>('/auth/me');
      } catch (error) {
        if (isApiError(error, 'unauthenticated') || isApiError(error, 'session_expired')) {
          await http.tokens.clear();
          return null;
        }
        // Offline at launch: keep the tokens and let the caller decide.
        throw error;
      }
    },

    me() {
      return http.get<ServerSession>('/auth/me');
    },

    async logout() {
      try {
        await http.post('/auth/logout');
      } catch (error) {
        // Already revoked or offline: the local sign-out still happens.
        if (!(error instanceof ApiError)) throw error;
      } finally {
        await http.tokens.clear();
      }
    },
  };
}
