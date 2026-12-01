import { describe, expect, it } from 'vitest';
import { distanceMetres, verifyScan, type ScanAttempt, type ScanContext } from '../src/checkpoint';
import { publicOrderId } from '../src/dto';
import { OrderStatus } from '../src/order';

const pharmacy = { latitude: 9.5092, longitude: -13.7122 };
const id = publicOrderId('DOC-4417');
const base: ScanContext = { orderId: id, status: OrderStatus.PREPARE, assignedCourierId: 'c1', expectedLocation: pharmacy };
const attempt: ScanAttempt = {
  token: { checkpoint: 'pickup', orderId: id, signature: 'sig' },
  scannedByCourierId: 'c1',
  location: pharmacy,
  scannedAt: new Date(),
};

describe('checkpoints', () => {
  it('accepts a valid pickup scan', () => {
    expect(verifyScan(attempt, base)).toEqual({ ok: true, flags: {} });
  });
  it('refuses a courier who is not assigned', () => {
    expect(verifyScan({ ...attempt, scannedByCourierId: 'c2' }, base)).toEqual({ ok: false, reason: 'not_assigned_courier' });
  });
  it('label cannot be scanned twice', () => {
    expect(verifyScan(attempt, { ...base, status: OrderStatus.EN_COURS_DE_LIVRAISON })).toEqual({ ok: false, reason: 'wrong_status' });
  });
  it('refuses a pickup outside the geofence', () => {
    expect(verifyScan({ ...attempt, location: { latitude: 9.52, longitude: -13.7122 } }, base)).toEqual({ ok: false, reason: 'outside_geofence' });
  });
  it('checkpoint 2 flags a far GPS fix but still accepts it', () => {
    const far = { latitude: 9.5192, longitude: -13.7122 };
    const r = verifyScan(
      { ...attempt, token: { checkpoint: 'reception', orderId: id, signature: 's', nonce: 'n', expiresAt: new Date(Date.now() + 30_000) }, location: far },
      { ...base, status: OrderStatus.EN_COURS_DE_LIVRAISON, expectedLocation: pharmacy },
    );
    expect(r.ok && r.flags.locationVarianceMetres).toBeTruthy();
    expect(distanceMetres(far, pharmacy)).toBeGreaterThan(1000);
  });
  it('a reception token scanned after rotation is refused; offline scans are judged by capture time', () => {
    const expiresAt = new Date(new Date('2026-08-06T10:00:00Z').getTime() + 30_000);
    const token = { checkpoint: 'reception' as const, orderId: id, signature: 's', nonce: 'n', expiresAt };
    const ctx = { ...base, status: OrderStatus.EN_COURS_DE_LIVRAISON };
    expect(verifyScan({ ...attempt, token, scannedAt: new Date(expiresAt.getTime() + 1) }, ctx)).toEqual({ ok: false, reason: 'token_expired' });
    expect(verifyScan({ ...attempt, token, scannedAt: new Date(expiresAt.getTime() - 1) }, ctx).ok).toBe(true);
  });
});
