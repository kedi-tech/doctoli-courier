/** Pure formatting and ordering for the offers list. No React, no native modules. */

/** "2,4 km": one decimal, French decimal comma. */
export function formatDistanceKm(km: number): string {
  return `${km.toFixed(1).replace('.', ',')} km`;
}

/**
 * Time left as m:ss. Partial seconds round up so the timer reads 0:00 only when
 * the offer has really expired, and it is clamped so it is never negative.
 */
export function formatCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/** Soonest expiry first. Returns a new array. */
export function sortOffersBySoonestExpiry<T extends { offerExpiresAt: Date }>(offers: readonly T[]): T[] {
  return [...offers].sort((a, b) => a.offerExpiresAt.getTime() - b.offerExpiresAt.getTime());
}
