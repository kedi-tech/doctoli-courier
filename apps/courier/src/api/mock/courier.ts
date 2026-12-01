/**
 * The mock courier API — what the server will do, run in-process.
 *
 * Scan verdicts come from `verifyScan` in `@doctoli/domain/checkpoint`, the
 * same rules the real server applies; this file adds only what the domain
 * function leaves to the server: finding the order, checking the token's
 * secret (the label payload, the patient's code) and applying the transition.
 * Geofence and expiry are never re-implemented here.
 */

import {
  RECEPTION_TOKEN_TTL_MS,
  statusAfterScan,
  verifyScan,
  type Checkpoint,
  type ScanAttempt,
  type ScanContext,
  type ScanVerdict,
} from '@doctoli/domain/checkpoint';
import type { CourierOrderView, GeoPoint, ProofOfDelivery, PublicOrderId } from '@doctoli/domain/dto';
import { gnf } from '@doctoli/domain/money';
import { OrderStatus } from '@doctoli/domain/order';

import { UserFacingError } from '../../lib/errors';
import { isSameUtcDay } from '../../lib/wallet-format';
import { isFailureReason } from '../../lib/failure-reasons';
import type { CourierAppApi } from '../contract';
import {
  pickupLabelPayload,
  toMissionView,
  toOffer,
  type CourierAccount,
  type CourierOrderRecord,
  type MockStore,
} from './store';

const OPEN_MISSION_STATUSES: readonly OrderStatus[] = [
  OrderStatus.PREPARE,
  OrderStatus.EN_COURS_DE_LIVRAISON,
  OrderStatus.LIVRAISON_ECHOUEE,
];

export type MockCourierApiOptions = {
  /**
   * Demo only: judge a pickup scan as if the phone stood at the pharmacy. The
   * seeded pharmacies are in Conakry, so a tester anywhere else (or a phone
   * without a GPS fix) would always be "trop loin" and could never pick up.
   * Tests leave it off, so the 100 m geofence stays covered.
   */
  simulateOnSite?: boolean;
};

export function createMockCourierApi(
  store: MockStore,
  { simulateOnSite = false }: MockCourierApiOptions = {},
): CourierAppApi {
  function requireCourier(): CourierAccount {
    const courier = store.currentCourier();
    if (!courier) throw new UserFacingError('Connectez-vous pour continuer.');
    return courier;
  }

  function isOpenOffer(record: CourierOrderRecord, courierId: string): boolean {
    return (
      record.status === OrderStatus.PREPARE &&
      record.assignedCourierId === undefined &&
      store.now() < record.offerExpiresAt.getTime() &&
      !store.courierState(courierId).declined.has(record.id)
    );
  }

  function requireOwnMission(id: PublicOrderId): CourierOrderRecord {
    const courier = requireCourier();
    const record = store.findOrder(id);
    if (!record || record.assignedCourierId !== courier.id) {
      throw new UserFacingError('Course introuvable.');
    }
    return record;
  }

  /**
   * Judges one scan at the server's clock, never at a time the client chose.
   *
   * - Online, the scan happens now: `attempt.scannedAt` is replaced by
   *   `store.now()`, so a backdated scan cannot slip inside a token's TTL.
   * - Offline (synced later), the captured time is kept — it is when the
   *   package changed hands — but only if it is believable: not after the
   *   sync (`now`), and for a reception scan not before the token was issued
   *   and strictly before issue + TTL.
   *
   * An accepted reception burns the token: the same code never works twice.
   */
  function judge(checkpoint: Checkpoint, claimed: ScanAttempt, capturedOffline: boolean): ScanVerdict {
    const courier = requireCourier();
    const now = store.now();
    if (capturedOffline && claimed.scannedAt.getTime() > now) {
      return { ok: false, reason: 'token_expired' };
    }
    const attempt: ScanAttempt = capturedOffline ? claimed : { ...claimed, scannedAt: new Date(now) };
    // The scanner is whoever holds the session, not whoever the payload names:
    // otherwise one courier could forge another's custody transfer.
    if (attempt.scannedByCourierId !== courier.id) {
      return { ok: false, reason: 'not_assigned_courier' };
    }
    const record = store.findOrder(attempt.token.orderId);
    if (!record) return { ok: false, reason: 'wrong_order' };
    if (attempt.token.checkpoint !== checkpoint) return { ok: false, reason: 'wrong_checkpoint' };

    const context: ScanContext = {
      orderId: record.id,
      status: record.status,
      assignedCourierId: record.assignedCourierId,
      expectedLocation: checkpoint === 'pickup' ? record.pharmacy.location : record.dropoff.pin,
    };

    let judged: ScanAttempt = attempt;
    if (checkpoint === 'pickup') {
      // The label's secret. On the real server this is a signature check.
      if (attempt.token.signature !== pickupLabelPayload(record.id)) {
        return { ok: false, reason: 'wrong_order' };
      }
      if (simulateOnSite) judged = { ...attempt, location: record.pharmacy.location };
    } else {
      // No token means the bag has not been picked up yet, or its code was
      // already used: either way the order is not at this step. Never fall
      // back to an expiry the client sent.
      const token = record.receptionToken;
      if (!token) return { ok: false, reason: 'wrong_status' };
      if (attempt.token.signature !== token.code) return { ok: false, reason: 'wrong_order' };
      // A scan "before" the code existed is a forged timestamp.
      if (attempt.scannedAt.getTime() < token.issuedAt) return { ok: false, reason: 'token_expired' };
      // The expiry is the server's, derived from when it issued the token.
      // Whatever `expiresAt` the client sent (or omitted) is overridden.
      judged = {
        ...attempt,
        token: { ...attempt.token, expiresAt: new Date(token.issuedAt + RECEPTION_TOKEN_TTL_MS) },
      };
    }

    const verdict = verifyScan(judged, context);
    if (!verdict.ok) return verdict;

    if (checkpoint === 'pickup') {
      store.transition(record.id, statusAfterScan('pickup'), { pickedUpAt: attempt.scannedAt });
      store.issueReceptionToken(record.id);
    } else {
      const variance = verdict.flags.locationVarianceMetres;
      const proof: ProofOfDelivery = {
        scannedAt: attempt.scannedAt,
        location: attempt.location,
        courierId: courier.id,
        capturedOffline,
        ...(variance !== undefined ? { locationVariance: { metres: Math.round(variance) } } : {}),
      };
      // Burn the code with the delivery: a replay finds no token.
      store.transition(record.id, statusAfterScan('reception'), { proof, receptionToken: undefined });
      store.credit(courier.id, record.courierFee);
    }
    return verdict;
  }

  return {
    async goOnline(at: GeoPoint) {
      const courier = requireCourier();
      const state = store.courierState(courier.id);
      state.online = true;
      state.location = at;
      store.notify();
    },

    async goOffline() {
      const courier = requireCourier();
      store.courierState(courier.id).online = false;
      store.notify();
    },

    async listOffers() {
      const courier = store.currentCourier();
      if (!courier || !store.courierState(courier.id).online) return [];
      return store
        .allOrders()
        .filter((record) => isOpenOffer(record, courier.id))
        .sort((a, b) => a.offerExpiresAt.getTime() - b.offerExpiresAt.getTime())
        .map(toOffer);
    },

    async acceptOffer(id) {
      const courier = requireCourier();
      if (!store.courierState(courier.id).online) {
        throw new UserFacingError('Passez en ligne pour accepter une course.');
      }
      const record = store.findOrder(id);
      if (!record) throw new UserFacingError('Course introuvable.');
      if (record.assignedCourierId === courier.id) return toMissionView(record);
      if (record.assignedCourierId !== undefined) {
        throw new UserFacingError('Cette course a déjà été acceptée par un autre coursier.');
      }
      if (store.now() >= record.offerExpiresAt.getTime()) {
        throw new UserFacingError('Cette offre a expiré.');
      }
      if (record.status !== OrderStatus.PREPARE || store.courierState(courier.id).declined.has(id)) {
        throw new UserFacingError('Cette offre n’est plus disponible.');
      }
      const updated = store.updateOrder(id, (current) => ({
        ...current,
        assignedCourierId: courier.id,
        acceptedAt: new Date(store.now()),
      }));
      return toMissionView(updated);
    },

    async declineOffer(id) {
      const courier = requireCourier();
      store.courierState(courier.id).declined.add(id);
      store.notify();
    },

    async submitScan(checkpoint, attempt) {
      return judge(checkpoint, attempt, false);
    },

    async syncQueuedScans(scans) {
      // Applied in capture order, so a pickup queued before a reception lands
      // first; verdicts are returned in the order they were sent.
      const order = scans
        .map((scan, index) => ({ scan, index }))
        .sort((a, b) => a.scan.scannedAt.getTime() - b.scan.scannedAt.getTime());
      const verdicts: ScanVerdict[] = new Array(scans.length);
      for (const { scan, index } of order) {
        const { queuedAt: _queuedAt, syncAttempts: _syncAttempts, ...attempt } = scan;
        verdicts[index] = judge(scan.token.checkpoint, attempt, true);
      }
      return verdicts;
    },

    async reportArrival(id) {
      const record = requireOwnMission(id);
      if (record.status !== OrderStatus.EN_COURS_DE_LIVRAISON) {
        throw new UserFacingError('Le colis n’a pas encore été récupéré à la pharmacie.');
      }
      store.updateOrder(id, (current) => ({ ...current, arrivedAt: new Date(store.now()) }));
    },

    async reportFailedDelivery(id, reason) {
      const record = requireOwnMission(id);
      if (!isFailureReason(reason)) throw new UserFacingError('Motif d’échec inconnu.');
      if (record.status !== OrderStatus.EN_COURS_DE_LIVRAISON) {
        throw new UserFacingError('Le colis n’a pas encore été récupéré à la pharmacie.');
      }
      const updated = store.transition(id, OrderStatus.LIVRAISON_ECHOUEE, {
        failure: { reason, at: new Date(store.now()) },
      });
      return toMissionView(updated);
    },

    async getWalletBalance() {
      return store.courierState(requireCourier().id).balance;
    },

    async requestPayout(expected) {
      const state = store.courierState(requireCourier().id);
      if (state.balance <= 0) throw new UserFacingError('Aucun gain à retirer.');
      if (expected !== state.balance) throw new UserFacingError('Le solde a changé, réessayez.');
      const amount = state.balance;
      state.balance = gnf(0);
      store.notify();
      return { reference: store.nextPayoutReference(), amount };
    },

    async listMissions(): Promise<CourierOrderView[]> {
      const courier = store.currentCourier();
      if (!courier) return [];
      return store
        .allOrders()
        .filter(
          (record) =>
            record.assignedCourierId === courier.id && OPEN_MISSION_STATUSES.includes(record.status),
        )
        .map(toMissionView);
    },

    async listCompletedToday() {
      const courier = store.currentCourier();
      if (!courier) return [];
      return store
        .allOrders()
        .flatMap((record) => {
          const deliveredAt = record.proof?.scannedAt;
          if (
            record.assignedCourierId !== courier.id ||
            record.status !== OrderStatus.LIVRE ||
            !deliveredAt ||
            !isSameUtcDay(deliveredAt, store.now())
          ) {
            return [];
          }
          // A fresh, minimal object: no dropoff, address or patient field exists on it.
          return [
            {
              id: record.id,
              pharmacyName: record.pharmacy.name,
              deliveredAt: new Date(deliveredAt),
              fee: record.courierFee,
            },
          ];
        })
        .sort((a, b) => a.deliveredAt.getTime() - b.deliveredAt.getTime());
    },

    async getMission(id) {
      const record = requireOwnMission(id);
      if (!OPEN_MISSION_STATUSES.includes(record.status)) {
        throw new UserFacingError('Cette course est terminée.');
      }
      return toMissionView(record);
    },
  };
}
