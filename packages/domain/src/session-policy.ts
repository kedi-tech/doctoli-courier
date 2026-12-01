/**
 * Session rules shared by every app, so the five sign-in flows cannot drift
 * apart: one demo OTP and one idle-timeout table.
 */

/** The one code every mock sign-in accepts. Demo only; real OTPs come from SMS. */
export const DEMO_OTP_CODE = '000000';

export type AppKind = 'patient' | 'pharmacy' | 'courier' | 'clinic' | 'ops' | 'governance' | 'insurer';

const MINUTE = 60_000;

/**
 * How long a session may sit untouched before it must be re-authenticated.
 * Back-office apps show other people's records on shared desktops, so they
 * lock fast; the pharmacy counter is busy but supervised; phones belong to
 * one person and never time out.
 */
export const IDLE_TIMEOUT_MS: Record<AppKind, number | null> = {
  patient: null,
  courier: null,
  pharmacy: 60 * MINUTE,
  clinic: 15 * MINUTE,
  ops: 15 * MINUTE,
  governance: 15 * MINUTE,
  insurer: 15 * MINUTE,
};

export function isIdleExpired(app: AppKind, lastActivityAt: number, now: number): boolean {
  const limit = IDLE_TIMEOUT_MS[app];
  return limit !== null && now - lastActivityAt >= limit;
}
