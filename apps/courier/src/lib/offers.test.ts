import { describe, expect, it } from 'vitest';

import { formatCountdown, formatDistanceKm, sortOffersBySoonestExpiry } from './offers';

describe('formatDistanceKm', () => {
  it('uses one decimal and the French decimal comma', () => {
    expect(formatDistanceKm(2.4)).toBe('2,4 km');
    expect(formatDistanceKm(2)).toBe('2,0 km');
    expect(formatDistanceKm(3.456)).toBe('3,5 km');
  });
});

describe('formatCountdown', () => {
  it('formats m:ss', () => {
    expect(formatCountdown(75_000)).toBe('1:15');
    expect(formatCountdown(9_000)).toBe('0:09');
    expect(formatCountdown(600_000)).toBe('10:00');
  });
  it('rounds partial seconds up so it never shows 0:00 while time remains', () => {
    expect(formatCountdown(8_200)).toBe('0:09');
    expect(formatCountdown(1)).toBe('0:01');
  });
  it('floors at 0:00 and is never negative', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-5_000)).toBe('0:00');
  });
});

describe('sortOffersBySoonestExpiry', () => {
  it('orders soonest expiry first without mutating the input', () => {
    const a = { id: 'a', offerExpiresAt: new Date(3000) };
    const b = { id: 'b', offerExpiresAt: new Date(1000) };
    const c = { id: 'c', offerExpiresAt: new Date(2000) };
    const input = [a, b, c];
    expect(sortOffersBySoonestExpiry(input).map((o) => o.id)).toEqual(['b', 'c', 'a']);
    expect(input.map((o) => o.id)).toEqual(['a', 'b', 'c']);
  });
});
