import { describe, expect, it } from 'vitest';

import { formatPhoneGroups, formatTimeHHmm, isSameUtcDay } from './wallet-format';

describe('formatPhoneGroups', () => {
  it('groups a 9-digit Guinean number as 3-2-2-2', () => {
    expect(formatPhoneGroups('620114477')).toBe('620 11 44 77');
  });
  it('ignores spaces, dashes and a +224 prefix', () => {
    expect(formatPhoneGroups('+224 620-11-44-77')).toBe('620 11 44 77');
    expect(formatPhoneGroups('224620114477')).toBe('620 11 44 77');
  });
  it('leaves anything that is not 9 digits readable', () => {
    expect(formatPhoneGroups('12345')).toBe('12345');
  });
});

describe('formatTimeHHmm', () => {
  it('formats in UTC (Conakry is UTC+0) with leading zeros', () => {
    expect(formatTimeHHmm(new Date(Date.UTC(2026, 10, 23, 7, 5)))).toBe('07:05');
    expect(formatTimeHHmm(new Date(Date.UTC(2026, 10, 23, 23, 59)))).toBe('23:59');
  });
});

describe('isSameUtcDay', () => {
  const noon = Date.UTC(2026, 10, 23, 12);
  it('is true within the same UTC day, edges included', () => {
    expect(isSameUtcDay(new Date(Date.UTC(2026, 10, 23, 0, 0)), noon)).toBe(true);
    expect(isSameUtcDay(new Date(Date.UTC(2026, 10, 23, 23, 59, 59)), noon)).toBe(true);
  });
  it('is false the minute before and after', () => {
    expect(isSameUtcDay(new Date(Date.UTC(2026, 10, 22, 23, 59, 59)), noon)).toBe(false);
    expect(isSameUtcDay(new Date(Date.UTC(2026, 10, 24, 0, 0)), noon)).toBe(false);
  });
});
