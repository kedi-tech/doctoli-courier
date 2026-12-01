/**
 * The single place the courier app reaches for an API.
 *
 * Screens import from here and never from the mock or the HTTP client.
 * `EXPO_PUBLIC_API_URL` set: the real backend (FRONTEND-API §1); unset: the
 * mock, unchanged.
 */

import type { CourierAppApi, CourierAuthApi, CurrentCourier } from '@/api/contract';
import { backendCourierApi, backendCourierAuthApi, getBackendCourier, subscribeChanges } from '@/api/backend/courier';
import { USE_BACKEND } from '@/api/backend/http';
import { createCourierMock } from '@/api/mock';

// The app's demo mock treats pickup scans as made at the pharmacy; see
// `simulateOnSite`. The real server keeps the 100 m geofence.
const mock = createCourierMock({ simulateOnSite: true });

export const courierApi: CourierAppApi = USE_BACKEND ? backendCourierApi : mock.courierApi;
export const authApi: CourierAuthApi = USE_BACKEND ? backendCourierAuthApi : mock.authApi;

export function getCurrentCourier(): CurrentCourier | null {
  return USE_BACKEND ? getBackendCourier() : mock.getCurrentCourier();
}

/** Mock: pushed on every write. Server: polled every 5 s while a screen listens. */
export const subscribeToMockChanges: (cb: () => void) => () => void = USE_BACKEND
  ? subscribeChanges
  : mock.subscribe;

export { UNKNOWN_COURIER_MESSAGE } from '@/api/mock/auth';
export { FAILURE_REASONS, type FailureReason } from '@/lib/failure-reasons';
export { onSessionLost, USE_BACKEND } from '@/api/backend/http';
