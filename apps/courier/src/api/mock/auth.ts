/**
 * Mock phone-first sign-in for couriers.
 *
 * Shaped like the counter's: a code is only sent to a number DÔCTÔLI has
 * enrolled as a courier, and the code is the shared demo one. Session
 * persistence is not here — this module stays pure so it runs under Node;
 * the app persists the session itself and hands it back through `restoreSession`.
 */

import type { OtpChallenge, OtpRequestResult } from '@doctoli/domain/contract';
import { normalisePhone } from '@doctoli/domain/session';
import { DEMO_OTP_CODE } from '@doctoli/domain/session-policy';

import type { CourierAuthApi, CourierOtpResult, CourierSession } from '../contract';
import type { MockStore } from './store';

/** What the sign-in screen says for `unknown_account`. */
export const UNKNOWN_COURIER_MESSAGE = "Ce numéro n'est pas enregistré comme coursier.";

const OTP_TTL_MS = 5 * 60 * 1000;
const RESEND_AFTER_MS = 30 * 1000;

export function createMockCourierAuthApi(store: MockStore): CourierAuthApi {
  let pending: { challengeId: string; courierId: string; expiresAt: number } | null = null;
  let session: CourierSession | null = null;

  return {
    async requestOtp(phone): Promise<OtpRequestResult> {
      const courier = store.findCourierByPhone(normalisePhone(phone));
      if (!courier) return { ok: false, reason: 'unknown_account' };

      const issuedAt = store.now();
      const challenge: OtpChallenge = {
        challengeId: `ch-${courier.id}-${issuedAt}`,
        expiresAt: new Date(issuedAt + OTP_TTL_MS),
        canResendAt: new Date(issuedAt + RESEND_AFTER_MS),
      };
      pending = {
        challengeId: challenge.challengeId,
        courierId: courier.id,
        expiresAt: challenge.expiresAt.getTime(),
      };
      return { ok: true, challenge };
    },

    async verifyOtp(challengeId, code): Promise<CourierOtpResult> {
      if (!pending || pending.challengeId !== challengeId || store.now() >= pending.expiresAt) {
        return { ok: false, reason: 'expired' };
      }
      if (code !== DEMO_OTP_CODE) return { ok: false, reason: 'invalid_code' };

      const courier = store.findCourier(pending.courierId);
      if (!courier) return { ok: false, reason: 'expired' };
      pending = null;
      session = {
        token: `tok-${courier.id}-${store.now()}`,
        courierId: courier.id,
        phone: courier.phone,
        fullName: courier.fullName,
        initials: courier.initials,
      };
      store.setCurrentCourier(courier.id);
      return { ok: true, session };
    },

    async restoreSession(stored) {
      const courier = store.findCourier(stored.courierId);
      if (!courier) return null;
      session = {
        token: stored.token,
        courierId: courier.id,
        phone: courier.phone,
        fullName: courier.fullName,
        initials: courier.initials,
      };
      store.setCurrentCourier(courier.id);
      return session;
    },

    async signOut() {
      pending = null;
      session = null;
      store.setCurrentCourier(null);
    },
  };
}
