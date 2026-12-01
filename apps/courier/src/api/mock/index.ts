/**
 * Builds one self-contained mock: a store, the courier API and sign-in over
 * it. Tests build a fresh one per case with their own clock; the app uses the
 * single instance in `client.ts`.
 */

import type { PublicOrderId } from '@doctoli/domain/dto';
import type { OrderStatus } from '@doctoli/domain/order';

import type { CurrentCourier } from '../contract';
import { createMockCourierAuthApi, UNKNOWN_COURIER_MESSAGE } from './auth';
import { createMockCourierApi } from './courier';
import { createMockStore, pickupLabelPayload } from './store';

export function createCourierMock(
  options: { now?: () => number; simulateOnSite?: boolean } = {},
) {
  const store = createMockStore({ now: options.now });
  const courierApi = createMockCourierApi(store, { simulateOnSite: options.simulateOnSite });
  const authApi = createMockCourierAuthApi(store);

  function record(id: PublicOrderId) {
    const found = store.findOrder(id);
    if (!found) throw new Error(`Unknown order ${id}`);
    return found;
  }

  return {
    courierApi,
    authApi,
    subscribe: store.subscribe,
    unknownAccountMessage: UNKNOWN_COURIER_MESSAGE,

    getCurrentCourier(): CurrentCourier | null {
      const courier = store.currentCourier();
      if (!courier) return null;
      return {
        id: courier.id,
        fullName: courier.fullName,
        initials: courier.initials,
        badgeCode: courier.badgeCode,
      };
    },

    /* The other sides of the counter, simulated. Not part of any client API. */
    /** What the pharmacy's printed label encodes. */
    pickupLabelPayload,
    /** What the patient's phone shows. */
    receptionCodeOf: (id: PublicOrderId): string => {
      const found = record(id);
      return found.receptionToken?.code ?? found.receptionCode;
    },
    /** The patient's phone refreshing its code: rotates it and restarts the TTL. */
    issueReceptionToken: (id: PublicOrderId) => store.issueReceptionToken(id),
    statusOf: (id: PublicOrderId): OrderStatus => record(id).status,
    proofOf: (id: PublicOrderId) => record(id).proof,
  };
}

export type CourierMock = ReturnType<typeof createCourierMock>;
