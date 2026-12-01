import { parseReceptionQr } from '@doctoli/domain/checkpoint';
import type { PublicOrderId } from '@doctoli/domain/dto';

export const COURIER_QR_PREFIX = 'doctoli:courier:';
export const PICKUP_QR_PREFIX = 'doctoli:pickup:';

export function courierBadgePayload(courierId: string): string {
  return `${COURIER_QR_PREFIX}${courierId}`;
}

/** The label QR is `doctoli:pickup:<orderId>`; anything else is not a label. */
export function parsePickupPayload(data: string): { orderId: PublicOrderId; signature: string } | null {
  const value = data.trim();
  if (!value.startsWith(PICKUP_QR_PREFIX)) return null;
  const orderId = value.slice(PICKUP_QR_PREFIX.length);
  if (!orderId) return null;
  // The label payload is itself the secret the server checks.
  return { orderId: orderId as PublicOrderId, signature: value };
}

/**
 * The patient's reception QR is `doctoli:reception:<orderId>:<code>`
 * (`encodeReceptionQr`). A scan is accepted only for this mission's order, and
 * yields the 6-digit code, which is then submitted exactly like a typed one.
 */
export function receptionCodeFromScan(
  data: string,
  missionOrderId: string,
): { ok: true; code: string } | { ok: false } {
  const parsed = parseReceptionQr(data.trim());
  if (!parsed || parsed.orderId !== missionOrderId) return { ok: false };
  return { ok: true, code: parsed.code };
}
