/**
 * Courier-only API surfaces the shared contract does not (yet) carry.
 *
 * `CourierApi` in `@doctoli/domain/contract` is the server's mission contract.
 * Two things the app needs are missing from it, so they are declared here,
 * locally, rather than widening the shared contract from one app:
 *
 * - sign-in (`CourierAuthApi`), shaped like `CounterAuthApi`;
 * - a read of the courier's own accepted missions (`CourierMissionsApi`):
 *   after `acceptOffer`, the shared contract has no call that returns the
 *   mission again, and the pickup → delivery switch only shows up there.
 */

import type {
  CourierApi,
  OtpChallenge,
  OtpRequestResult,
} from '@doctoli/domain/contract';
import type { CourierOrderView, PublicOrderId } from '@doctoli/domain/dto';
import type { Gnf } from '@doctoli/domain/money';

export type CourierSession = {
  token: string;
  courierId: string;
  phone: string;
  fullName: string;
  initials: string;
};

export type CourierOtpResult =
  | { ok: true; session: CourierSession }
  | { ok: false; reason: 'invalid_code' | 'expired' | 'too_many_attempts' };

/** Phone + OTP, like the counter: a courier is enrolled by DÔCTÔLI, not self-registered. */
export interface CourierAuthApi {
  requestOtp(phone: string): Promise<OtpRequestResult>;
  verifyOtp(challengeId: string, code: string): Promise<CourierOtpResult>;
  /**
   * Re-binds a previously issued session after an app restart, with no OTP.
   * Resolves to null when the session no longer belongs to a known courier.
   */
  restoreSession(stored: CourierSession): Promise<CourierSession | null>;
  signOut(): Promise<void>;
}

export interface CourierMissionsApi {
  /** The courier's accepted, still-open missions (pickup or delivery stage). */
  listMissions(): Promise<CourierOrderView[]>;
  /** One of the courier's own missions. Throws for anyone else's. */
  getMission(id: PublicOrderId): Promise<CourierOrderView>;
  /**
   * Missions this courier delivered today (Conakry day, UTC+0), oldest first.
   * Read-only and minimal: `getMission` refuses delivered orders because the
   * address is no longer the courier's business, so the wallet gets this
   * address-free summary instead.
   */
  listCompletedToday(): Promise<CompletedMission[]>;
}

/** One delivered mission, as the wallet shows it. Deliberately has no dropoff, address or patient data. */
export type CompletedMission = {
  id: PublicOrderId;
  pharmacyName: string;
  deliveredAt: Date;
  fee: Gnf;
};

export type CourierAppApi = CourierApi & CourierMissionsApi;

/** Who is signed in, for the header and the handover badge. */
export type CurrentCourier = {
  id: string;
  fullName: string;
  initials: string;
  /** The code the pharmacist scans or types into `handOverToCourier`. */
  badgeCode: string;
};

export type { OtpChallenge };
