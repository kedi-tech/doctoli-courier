import { describe, expect, it } from 'vitest';
import { DEMO_OTP_CODE, IDLE_TIMEOUT_MS, isIdleExpired } from '../src/session-policy';

describe('session policy', () => {
  it('uses one demo OTP code for every app', () => {
    expect(DEMO_OTP_CODE).toBe('000000');
  });

  it('expires a clinic session exactly at 15 minutes of inactivity', () => {
    expect(isIdleExpired('clinic', 0, 15 * 60_000 - 1)).toBe(false);
    expect(isIdleExpired('clinic', 0, 15 * 60_000)).toBe(true);
  });

  it('never expires patient or courier sessions', () => {
    expect(isIdleExpired('patient', 0, 10 ** 12)).toBe(false);
    expect(isIdleExpired('courier', 0, 10 ** 12)).toBe(false);
  });

  it('gives the pharmacy an hour and the back-office apps 15 minutes', () => {
    expect(IDLE_TIMEOUT_MS.pharmacy).toBe(60 * 60_000);
    for (const app of ['clinic', 'ops', 'governance', 'insurer'] as const) {
      expect(IDLE_TIMEOUT_MS[app]).toBe(15 * 60_000);
    }
  });
});
